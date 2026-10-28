-- =============================================================================
-- 384 — Ikat jabatan + grup otoritas ke user yang sudah ada + daftar fw-demo
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: master jabatan Grahatama; akun seed 350 (andi, dewi, …); 342 (fw_demo_persona)
--
-- Pemetaan:
--   andi     → Direktur Utama (1) — executive, approver
--   dewi     → Direktur Teknologi (1.01) — executive, approver (bukan unit-pemohon)
--   budi     → Kadiv Rekayasa PL (1.01.01) — approver
--   siti     → Kepala Unit Backend (1.01.01.01) — approver, unit-pemohon
--   tono     → Staff IT / Backend Engineer (1.01.01.01.1000) — unit-pemohon
--   hari     → Kadiv Pengadaan (1.04.04) — approver-pengadaan
--   ani      → Staff Pengadaan / Procurement Analyst (1.04.04.01.1001) — tim-pengadaan, unit-pemohon
--
-- Juga: hapus akun seed 383; masukkan 7 user di atas ke fw_demo_persona (label = jabatan)
-- Idempoten: penempatan/grup/persona dicek NOT EXISTS
--
--   ./script/run-pg-sql.sh docs/database/script/384_assign_jabatan_existing_fw_users.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_actor text;
    v_uj int := 0;
    v_grants int := 0;
    v_del_users int := 0;
    v_persona int := 0;
    v_sort int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.fw_demo_persona', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel fw_demo_persona belum ada. Jalankan 342 dulu.';
    END IF;

    SELECT user_id INTO v_actor
      FROM fw_users
     ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
     LIMIT 1;

    CREATE TEMP TABLE _map (
        username text PRIMARY KEY,
        jabatan_kode text NOT NULL,
        extra_groups text[] NOT NULL DEFAULT '{}',
        sort_order int NOT NULL
    ) ON COMMIT DROP;

    INSERT INTO _map (username, jabatan_kode, extra_groups, sort_order) VALUES
        ('andi', '1',               ARRAY['executive', 'approver'],                         10),
        ('dewi', '1.01',            ARRAY['executive', 'approver'],                         20),
        ('budi', '1.01.01',         ARRAY['approver'],                                      30),
        ('siti', '1.01.01.01',      ARRAY['approver', 'unit-pemohon'],                      40),
        ('tono', '1.01.01.01.1000', ARRAY['unit-pemohon'],                                  50),
        ('hari', '1.04.04',         ARRAY['approver-pengadaan'],                            60),
        ('ani',  '1.04.04.01.1001', ARRAY['tim-pengadaan', 'unit-pemohon'],                 70);
    IF EXISTS (
        SELECT 1 FROM _map m
         WHERE NOT EXISTS (SELECT 1 FROM fw_users u WHERE lower(u.username) = lower(m.username))
    ) THEN
        RAISE EXCEPTION 'Ada username target yang tidak ada di fw_users.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM _map m
         WHERE NOT EXISTS (SELECT 1 FROM jabatan j WHERE j.jabatan_kode = m.jabatan_kode AND j.active = 1)
    ) THEN
        RAISE EXCEPTION 'Ada jabatan_kode yang tidak ditemukan di master jabatan.';
    END IF;

    -- Nonaktifkan penempatan aktif lama untuk user target (ganti ke mapping baru)
    UPDATE user_jabatan uj
       SET active = 0, is_primary = 0, updated_at = NOW(), updated_by = v_actor
      FROM fw_users u
      JOIN _map m ON lower(u.username) = lower(m.username)
     WHERE uj.user_id = u.user_id AND uj.active = 1;

    INSERT INTO user_jabatan (
        user_jabatan_id, tenant_id, user_id, instansi_id, organisasi_id, jabatan_id,
        waktu_mulai, waktu_selesai, active, is_primary,
        jabatan_nama, jabatan_kode, organisasi_nama, organisasi_kode,
        created_by, updated_by
    )
    SELECT
        gen_random_uuid(),
        j.tenant_id,
        u.user_id,
        j.instansi_id,
        j.organisasi_id,
        j.jabatan_id,
        CURRENT_DATE,
        NULL,
        1,
        1,
        j.jabatan_nama,
        j.jabatan_kode,
        o.organisasi_nama,
        o.organisasi_kode,
        v_actor,
        v_actor
    FROM _map m
    JOIN fw_users u ON lower(u.username) = lower(m.username)
    JOIN jabatan j ON j.jabatan_kode = m.jabatan_kode AND j.active = 1
    JOIN organisasi o ON o.organisasi_id = j.organisasi_id
    WHERE NOT EXISTS (
        SELECT 1 FROM user_jabatan x
         WHERE x.user_id = u.user_id AND x.jabatan_id = j.jabatan_id AND x.active = 1
    );
    GET DIAGNOSTICS v_uj = ROW_COUNT;

    INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
    SELECT g.group_id, u.user_id, NOW(), NOW()
      FROM _map m
      JOIN fw_users u ON lower(u.username) = lower(m.username)
      CROSS JOIN LATERAL unnest(m.extra_groups) AS g(group_id)
     WHERE EXISTS (SELECT 1 FROM fw_groups fg WHERE fg.group_id = g.group_id)
       AND NOT EXISTS (
           SELECT 1 FROM fw_group_has_users x
            WHERE x.group_id = g.group_id AND x.user_id = u.user_id
       );
    GET DIAGNOSTICS v_grants = ROW_COUNT;

    -- Hapus akun contoh seed 383 (bukan user produksi)
    DELETE FROM fw_demo_persona p
     USING fw_users u
     WHERE p.user_id = u.user_id
       AND (
           lower(u.username) IN ('dirut', 'dirit', 'kadivit', 'kunitit', 'stafit', 'kadivpeng', 'stafpeng')
           OR (u.meta IS NOT NULL AND u.meta::jsonb->>'seed' = '383')
       );

    DELETE FROM fw_users u
     WHERE lower(u.username) IN ('dirut', 'dirit', 'kadivit', 'kunitit', 'stafit', 'kadivpeng', 'stafpeng')
        OR (u.meta IS NOT NULL AND u.meta::jsonb->>'seed' = '383');
    GET DIAGNOSTICS v_del_users = ROW_COUNT;

    -- Daftar persona fw-demo (label = nama jabatan)
    INSERT INTO fw_demo_persona (user_id, label, sort_order, active, created_by, updated_by)
    SELECT
        u.user_id,
        left(j.jabatan_nama, 120),
        m.sort_order,
        1,
        v_actor,
        v_actor
    FROM _map m
    JOIN fw_users u ON lower(u.username) = lower(m.username)
    JOIN jabatan j ON j.jabatan_kode = m.jabatan_kode AND j.active = 1
    WHERE NOT EXISTS (
        SELECT 1 FROM fw_demo_persona p WHERE p.user_id = u.user_id
    );
    GET DIAGNOSTICS v_persona = ROW_COUNT;

    -- Sinkron label/urutan bila persona sudah ada
    UPDATE fw_demo_persona p
       SET label = left(j.jabatan_nama, 120),
           sort_order = m.sort_order,
           active = 1,
           updated_by = v_actor,
           updated_at = NOW()
      FROM _map m
      JOIN fw_users u ON lower(u.username) = lower(m.username)
      JOIN jabatan j ON j.jabatan_kode = m.jabatan_kode AND j.active = 1
     WHERE p.user_id = u.user_id;

    SELECT COALESCE(MAX(sort_order), 0) INTO v_sort FROM fw_demo_persona;

    RAISE NOTICE '384: jabatan %, grant grup %, persona demo %, hapus seed-383 %, max_sort % (schema %).',
        v_uj, v_grants, v_persona, v_del_users, v_sort, v_schema;
END $$;
