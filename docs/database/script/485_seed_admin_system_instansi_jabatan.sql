-- =============================================================================
-- 485 — Instansi + jabatan aktif untuk akun admin (admin / admin_system)
--
-- Schema: DB_PG_SCHEMA di apps/api/.env (proyek ini: eproc)
-- Target khas: host 188.166.226.10, database integra_app
--
-- Username `admin` tidak ada di server; fallback `admin_system`.
-- - user_instansi: semua instansi yang ada (idempoten)
-- - user_jabatan: Direktur Utama GTN sebagai penempatan primary (bila belum ada)
--
-- Idempoten: ON CONFLICT / WHERE NOT EXISTS
-- Eksekusi (setelah konfirmasi):
--   ./script/run-pg-sql.sh docs/database/script/485_seed_admin_system_instansi_jabatan.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_user_id text;
    v_username text;
    v_gtn uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_org uuid;
    v_jab uuid;
    v_jab_nama text;
    v_jab_kode text;
    v_org_nama text;
    v_org_kode text;
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    SELECT u.user_id, u.username
      INTO v_user_id, v_username
      FROM fw_users u
     WHERE u.active = 1
       AND lower(u.username) IN ('admin', 'admin_system')
     ORDER BY CASE lower(u.username) WHEN 'admin' THEN 0 ELSE 1 END
     LIMIT 1;

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Tidak ada user aktif username admin / admin_system.';
    END IF;

    INSERT INTO user_instansi (user_id, instansi_id, created_at, updated_at)
    SELECT v_user_id, i.instansi_id, NOW(), NOW()
      FROM instansi i
     ON CONFLICT (user_id, instansi_id) DO NOTHING;
    GET DIAGNOSTICS v_n = ROW_COUNT;

    IF NOT EXISTS (
        SELECT 1
          FROM instansi
         WHERE instansi_id = v_gtn
    ) THEN
        SELECT instansi_id INTO v_gtn FROM instansi ORDER BY instansi_kode LIMIT 1;
    END IF;

    IF v_gtn IS NULL THEN
        RAISE EXCEPTION 'Tabel instansi kosong — tidak bisa memasang jabatan.';
    END IF;

    SELECT j.jabatan_id, j.jabatan_nama, j.jabatan_kode,
           o.organisasi_id, o.organisasi_nama, o.organisasi_kode
      INTO v_jab, v_jab_nama, v_jab_kode, v_org, v_org_nama, v_org_kode
      FROM jabatan j
      JOIN organisasi o ON o.organisasi_id = j.organisasi_id
     WHERE o.instansi_id = v_gtn
       AND j.jabatan_kode = '1'
       AND COALESCE(j.active, 1) = 1
     LIMIT 1;

    IF v_jab IS NULL THEN
        RAISE EXCEPTION 'Jabatan Direktur Utama (kode 1) untuk instansi % tidak ditemukan.', v_gtn;
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM user_jabatan uj
         WHERE uj.user_id = v_user_id
           AND uj.active = 1
    ) THEN
        INSERT INTO user_jabatan (
            user_jabatan_id,
            user_id,
            instansi_id,
            organisasi_id,
            jabatan_id,
            active,
            is_primary,
            jabatan_nama,
            jabatan_kode,
            organisasi_nama,
            organisasi_kode,
            created_by,
            updated_by,
            created_at,
            updated_at
        ) VALUES (
            gen_random_uuid(),
            v_user_id,
            v_gtn,
            v_org,
            v_jab,
            1,
            1,
            v_jab_nama,
            v_jab_kode,
            v_org_nama,
            v_org_kode,
            v_user_id,
            v_user_id,
            NOW(),
            NOW()
        );
    END IF;

    RAISE NOTICE '485: user % (%) — user_instansi baru %, jabatan Dirut GTN dipasang bila belum ada.',
        v_username, v_user_id, v_n;
END $$;
