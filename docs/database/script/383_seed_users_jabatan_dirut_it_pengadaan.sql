-- =============================================================================
-- 383 — Seed contoh user + penempatan jabatan (Dirut, IT, Pengadaan)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090 (jabatan/user_jabatan), master organisasi/jabatan Grahatama,
--            grup RBAC (executive, unit-pemohon, tim-pengadaan, approver)
--
-- Password semua: eproc2026
-- Idempoten: skip user/username yang sudah ada; user_jabatan dicek NOT EXISTS
--
-- Akun contoh:
--   dirut     → Direktur Utama
--   dirit     → Direktur Teknologi dan Produk Digital
--   kadivit   → Kepala Divisi Rekayasa Perangkat Lunak
--   kunitit   → Kepala Unit Pengembangan Backend dan Integrasi
--   stafit    → Backend Software Engineer (staff IT)
--   kadivpeng → Kepala Divisi Pengadaan dan Manajemen Aset (Kadiv Pengadaan)
--   stafpeng  → Procurement Analyst (Staff Pengadaan)
--
--   ./script/run-pg-sql.sh docs/database/script/383_seed_users_jabatan_dirut_it_pengadaan.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    -- bcrypt cost 10 untuk plaintext eproc2026 (sama seed 350)
    v_password text := '$2b$10$gvTnIXTpzAbSdInLL4ua9O.8NaJOeIAJbLpNt1Tc/d6VHGOXODt7a';
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_config_tenant uuid := 'a19e0000-0000-4000-8000-000000000001';
    v_actor text;
    v_users int := 0;
    v_uj int := 0;
    v_grants int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.jabatan', v_schema)) IS NULL
       OR to_regclass(format('%I.user_jabatan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel jabatan/user_jabatan belum ada. Jalankan 090 (+ seed organisasi) dulu.';
    END IF;

    SELECT user_id INTO v_actor
      FROM fw_users
     ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
     LIMIT 1;
    IF v_actor IS NULL OR v_actor = '' THEN
        RAISE EXCEPTION 'Tidak ada fw_users.';
    END IF;

    -- Tenant dari meta user bila ada
    SELECT COALESCE(
        (
            SELECT NULLIF(trim(u.meta::jsonb->>'tenant_id'), '')::uuid
              FROM fw_users u
             WHERE u.meta IS NOT NULL
               AND NULLIF(trim(u.meta::jsonb->>'tenant_id'), '') IS NOT NULL
             ORDER BY CASE WHEN COALESCE(u.isadmin, 0) <> 0 THEN 0 ELSE 1 END, u.user_id
             LIMIT 1
        ),
        v_instansi
    ) INTO v_instansi;

    CREATE TEMP TABLE _seed_uj (
        username text PRIMARY KEY,
        nama text NOT NULL,
        email text NOT NULL,
        jabatan_kode text NOT NULL,
        groups text[] NOT NULL
    ) ON COMMIT DROP;

    INSERT INTO _seed_uj (username, nama, email, jabatan_kode, groups) VALUES
        ('dirut',     'Ahmad Dirut Sampurno',   'dirut@eproc.local',     '1',               ARRAY['executive', 'approver']),
        ('dirit',     'Budi Direktur IT',       'dirit@eproc.local',     '1.01',            ARRAY['executive', 'approver', 'unit-pemohon']),
        ('kadivit',   'Citra Kadiv IT',         'kadivit@eproc.local',   '1.01.01',         ARRAY['unit-pemohon', 'approver']),
        ('kunitit',   'Dedi Kepala Unit IT',    'kunitit@eproc.local',   '1.01.01.01',      ARRAY['unit-pemohon', 'approver']),
        ('stafit',    'Eka Staff IT',           'stafit@eproc.local',    '1.01.01.01.1000', ARRAY['unit-pemohon']),
        ('kadivpeng', 'Farah Kadiv Pengadaan',  'kadivpeng@eproc.local', '1.04.04',         ARRAY['tim-pengadaan', 'approver-pengadaan', 'unit-pemohon']),
        ('stafpeng',  'Gita Staff Pengadaan',   'stafpeng@eproc.local',  '1.04.04.01.1001', ARRAY['tim-pengadaan', 'unit-pemohon']);

    -- Pastikan semua jabatan_kode ada
    IF EXISTS (
        SELECT 1 FROM _seed_uj s
         WHERE NOT EXISTS (SELECT 1 FROM jabatan j WHERE j.jabatan_kode = s.jabatan_kode AND j.active = 1)
    ) THEN
        RAISE EXCEPTION 'Ada jabatan_kode seed yang tidak ditemukan di master jabatan.';
    END IF;

    -- Pastikan grup ada
    IF EXISTS (
        SELECT 1
          FROM _seed_uj s
          CROSS JOIN LATERAL unnest(s.groups) g(group_id)
         WHERE NOT EXISTS (SELECT 1 FROM fw_groups fg WHERE fg.group_id = g.group_id)
    ) THEN
        RAISE EXCEPTION 'Ada group_id seed yang belum ada di fw_groups.';
    END IF;

    -- Insert user
    INSERT INTO fw_users (
        user_id, username, password, nama, email,
        active, isadmin, meta, created_at, updated_at
    )
    SELECT
        substr(md5('seed-383-a:' || s.username) || md5('seed-383-b:' || s.username), 1, 40),
        s.username,
        v_password,
        s.nama,
        s.email,
        1,
        0,
        json_build_object('seed', '383', 'tenant_id', v_tenant::text, 'jabatan_kode', s.jabatan_kode),
        NOW(),
        NOW()
    FROM _seed_uj s
    WHERE NOT EXISTS (
        SELECT 1 FROM fw_users u WHERE lower(u.username) = lower(s.username)
    );
    GET DIAGNOSTICS v_users = ROW_COUNT;

    -- Update meta tenant/jabatan bila user sudah ada (tanpa ubah password)
    UPDATE fw_users u
       SET meta = COALESCE(u.meta::jsonb, '{}'::jsonb)
                  || jsonb_build_object(
                      'seed', '383',
                      'tenant_id', v_instansi::text,
                      'jabatan_kode', s.jabatan_kode
                  ),
           updated_at = NOW()
      FROM _seed_uj s
     WHERE lower(u.username) = lower(s.username);

    -- Penempatan jabatan (primary aktif)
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
    FROM _seed_uj s
    JOIN fw_users u ON lower(u.username) = lower(s.username)
    JOIN jabatan j ON j.jabatan_kode = s.jabatan_kode AND j.active = 1
    JOIN organisasi o ON o.organisasi_id = j.organisasi_id
    WHERE NOT EXISTS (
        SELECT 1 FROM user_jabatan uj
         WHERE uj.user_id = u.user_id
           AND uj.jabatan_id = j.jabatan_id
           AND uj.active = 1
    );
    GET DIAGNOSTICS v_uj = ROW_COUNT;

    -- Grant grup RBAC
    INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
    SELECT g.group_id, u.user_id, NOW(), NOW()
      FROM _seed_uj s
      JOIN fw_users u ON lower(u.username) = lower(s.username)
      CROSS JOIN LATERAL unnest(s.groups) AS g(group_id)
     WHERE NOT EXISTS (
         SELECT 1 FROM fw_group_has_users x
          WHERE x.group_id = g.group_id AND x.user_id = u.user_id
     );
    GET DIAGNOSTICS v_grants = ROW_COUNT;

    RAISE NOTICE '383: user baru %, penempatan jabatan %, grant grup % (schema %).',
        v_users, v_uj, v_grants, v_schema;
END $$;
