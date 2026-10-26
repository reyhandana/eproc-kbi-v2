-- =============================================================================
-- 352 — Ganti seed vendor: hapus eko/fitri, buat 10 user nama PT
--
-- Password: eproc2026
-- Username → nama:
--   maju → PT Maju Bersama
--   nusantara → PT Nusantara Jaya
--   cahaya → PT Cahaya Abadi
--   rezeki → PT Sumber Rezeki
--   bintang → PT Bintang Timur
--   mandiri → PT Karya Mandiri
--   sejahtera → PT Sejahtera Abadi
--   prima → PT Prima Solusi
--   teknik → PT Global Teknik
--   mitra → PT Mitra Utama
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
--   ./script/run-pg-sql.sh docs/database/script/352_replace_vendor_users_pt_names.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_password text := '$2b$10$gvTnIXTpzAbSdInLL4ua9O.8NaJOeIAJbLpNt1Tc/d6VHGOXODt7a';
    v_del int := 0;
    v_users int := 0;
    v_grants int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_namespace n, pg_class c
                   WHERE n.nspname = v_schema AND c.relnamespace = n.oid AND c.relname = 'fw_groups') THEN
        RAISE EXCEPTION 'Tabel fw_groups tidak ditemukan.';
    END IF;

    -- Hapus seed vendor lama (nama orang) eko / fitri
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_group_has_users g
        WHERE g.user_id IN (
            SELECT u.user_id FROM %1$I.fw_users u
            WHERE lower(u.username) IN ('eko', 'fitri')
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_sessions s
        WHERE s.user_id IN (
            SELECT u.user_id FROM %1$I.fw_users u
            WHERE lower(u.username) IN ('eko', 'fitri')
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_user_has_actions a
        WHERE a.user_id IN (
            SELECT u.user_id FROM %1$I.fw_users u
            WHERE lower(u.username) IN ('eko', 'fitri')
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_user_has_modules m
        WHERE m.user_id IN (
            SELECT u.user_id FROM %1$I.fw_users u
            WHERE lower(u.username) IN ('eko', 'fitri')
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_users u
        WHERE lower(u.username) IN ('eko', 'fitri')
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_del = ROW_COUNT;

    EXECUTE format('DROP TABLE IF EXISTS %I._tmp_vendor_pt', v_schema);
    EXECUTE format(
        $sql$
        CREATE TABLE %1$I._tmp_vendor_pt (
            username text PRIMARY KEY,
            nama text NOT NULL,
            email text NOT NULL
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %1$I._tmp_vendor_pt (username, nama, email) VALUES
            ('maju',      'PT Maju Bersama',    'maju@eproc.local'),
            ('nusantara', 'PT Nusantara Jaya',  'nusantara@eproc.local'),
            ('cahaya',    'PT Cahaya Abadi',    'cahaya@eproc.local'),
            ('rezeki',    'PT Sumber Rezeki',   'rezeki@eproc.local'),
            ('bintang',   'PT Bintang Timur',   'bintang@eproc.local'),
            ('mandiri',   'PT Karya Mandiri',   'mandiri@eproc.local'),
            ('sejahtera', 'PT Sejahtera Abadi', 'sejahtera@eproc.local'),
            ('prima',     'PT Prima Solusi',    'prima@eproc.local'),
            ('teknik',    'PT Global Teknik',   'teknik@eproc.local'),
            ('mitra',     'PT Mitra Utama',     'mitra@eproc.local')
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_users (
            user_id, username, password, nama, email,
            active, isadmin, meta, created_at, updated_at
        )
        SELECT
            substr(md5('seed-a:' || t.username) || md5('seed-b:' || t.username), 1, 40),
            t.username,
            %2$L,
            t.nama,
            t.email,
            1,
            0,
            json_build_object('seed', '352', 'group_id', 'vendor'),
            NOW(),
            NOW()
        FROM %1$I._tmp_vendor_pt t
        WHERE NOT EXISTS (
            SELECT 1 FROM %1$I.fw_users u WHERE lower(u.username) = lower(t.username)
        )
        $sql$,
        v_schema,
        v_password
    );
    GET DIAGNOSTICS v_users = ROW_COUNT;

    -- Update nama/email bila username sudah ada (idempotent re-run)
    EXECUTE format(
        $sql$
        UPDATE %1$I.fw_users u
        SET nama = t.nama,
            email = t.email,
            password = %2$L,
            updated_at = NOW()
        FROM %1$I._tmp_vendor_pt t
        WHERE lower(u.username) = lower(t.username)
        $sql$,
        v_schema,
        v_password
    );

    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_group_has_users (group_id, user_id, created_at, updated_at)
        SELECT 'vendor', u.user_id, NOW(), NOW()
        FROM %1$I._tmp_vendor_pt t
        JOIN %1$I.fw_users u ON lower(u.username) = lower(t.username)
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups g WHERE g.group_id = 'vendor')
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.fw_group_has_users x
              WHERE x.group_id = 'vendor' AND x.user_id = u.user_id
          )
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_grants = ROW_COUNT;

    EXECUTE format('DROP TABLE IF EXISTS %I._tmp_vendor_pt', v_schema);

    RAISE NOTICE '352: hapus eko/fitri=%; user PT baru=%; grant vendor=%; password=eproc2026.',
        v_del, v_users, v_grants;
END $$;
