-- =============================================================================
-- 350 — Seed 2 user per grup RBAC (kecuali developer & admin-sistem)
--
-- KEEP grup tanpa seed: developer, admin-sistem
-- Seed:
--   8 grup × 2 user (nama orang) + vendor × 10 user (nama PT)
--   = 26 user
--
-- Password semua: eproc2026
-- Idempoten: skip bila username sudah ada; grant grup NOT EXISTS
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
--   ./script/run-pg-sql.sh docs/database/script/350_seed_users_per_group_except_dev_admin.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    -- bcrypt cost 10 untuk plaintext eproc2026
    v_password text := '$2b$10$gvTnIXTpzAbSdInLL4ua9O.8NaJOeIAJbLpNt1Tc/d6VHGOXODt7a';
    v_users int := 0;
    v_grants int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format('DROP TABLE IF EXISTS %I._tmp_seed_group_users', v_schema);
    EXECUTE format(
        $sql$
        CREATE TABLE %1$I._tmp_seed_group_users (
            group_id text NOT NULL,
            username text NOT NULL,
            nama text NOT NULL,
            email text NOT NULL
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %1$I._tmp_seed_group_users (group_id, username, nama, email) VALUES
            ('approver',       'budi',      'Budi Santoso',           'budi@eproc.local'),
            ('approver',       'siti',      'Siti Aminah',            'siti@eproc.local'),
            ('executive',      'andi',      'Andi Wijaya',            'andi@eproc.local'),
            ('executive',      'dewi',      'Dewi Kartika',           'dewi@eproc.local'),
            ('kepatuhan',      'rudi',      'Rudi Firmansyah',        'rudi@eproc.local'),
            ('kepatuhan',      'nina',      'Nina Kusuma',            'nina@eproc.local'),
            ('keu',            'agus',      'Agus Pratama',           'agus@eproc.local'),
            ('keu',            'rina',      'Rina Marlina',           'rina@eproc.local'),
            ('legal',          'dono',      'Dono Saputra',           'dono@eproc.local'),
            ('legal',          'lina',      'Lina Handayani',         'lina@eproc.local'),
            ('penilai-vendor', 'joko',      'Joko Susilo',            'joko@eproc.local'),
            ('penilai-vendor', 'maya',      'Maya Putri',             'maya@eproc.local'),
            ('approver-pengadaan', 'hari',  'Hari Setiawan',          'hari@eproc.local'),
            ('tim-pengadaan',  'ani',       'Ani Rahayu',             'ani@eproc.local'),
            ('tim-pengadaan',  'wawan',     'Wawan Nugroho',          'wawan@eproc.local'),
            ('unit-pemohon',   'tono',      'Tono Wibowo',            'tono@eproc.local'),
            ('unit-pemohon',   'yuni',      'Yuni Astuti',            'yuni@eproc.local'),
            -- vendor: nama PT (bukan nama orang)
            ('vendor', 'maju',       'PT Maju Bersama',        'maju@eproc.local'),
            ('vendor', 'nusantara',  'PT Nusantara Jaya',      'nusantara@eproc.local'),
            ('vendor', 'cahaya',     'PT Cahaya Abadi',        'cahaya@eproc.local'),
            ('vendor', 'rezeki',     'PT Sumber Rezeki',       'rezeki@eproc.local'),
            ('vendor', 'bintang',    'PT Bintang Timur',       'bintang@eproc.local'),
            ('vendor', 'mandiri',    'PT Karya Mandiri',       'mandiri@eproc.local'),
            ('vendor', 'sejahtera',  'PT Sejahtera Abadi',     'sejahtera@eproc.local'),
            ('vendor', 'prima',      'PT Prima Solusi',        'prima@eproc.local'),
            ('vendor', 'teknik',     'PT Global Teknik',       'teknik@eproc.local'),
            ('vendor', 'mitra',      'PT Mitra Utama',         'mitra@eproc.local')
        $sql$,
        v_schema
    );

    -- Pastikan grup target ada
    EXECUTE format(
        $sql$
        SELECT count(*) FROM %1$I._tmp_seed_group_users s
        WHERE NOT EXISTS (SELECT 1 FROM %1$I.fw_groups g WHERE g.group_id = s.group_id)
        $sql$,
        v_schema
    ) INTO v_grants;
    IF v_grants > 0 THEN
        RAISE EXCEPTION 'Ada group_id seed yang belum ada di fw_groups (% baris).', v_grants;
    END IF;
    v_grants := 0;

    -- Insert user (idempoten per username)
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_users (
            user_id, username, password, nama, email,
            active, isadmin, meta, created_at, updated_at
        )
        SELECT
            substr(md5('seed-a:' || s.username) || md5('seed-b:' || s.username), 1, 40),
            s.username,
            %2$L,
            s.nama,
            s.email,
            1,
            0,
            json_build_object('seed', '350', 'group_id', s.group_id),
            NOW(),
            NOW()
        FROM %1$I._tmp_seed_group_users s
        WHERE NOT EXISTS (
            SELECT 1 FROM %1$I.fw_users u WHERE lower(u.username) = lower(s.username)
        )
        $sql$,
        v_schema,
        v_password
    );
    GET DIAGNOSTICS v_users = ROW_COUNT;

    -- Assign ke grup (juga untuk user yang sudah ada dari seed sebelumnya)
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_group_has_users (group_id, user_id, created_at, updated_at)
        SELECT s.group_id, u.user_id, NOW(), NOW()
        FROM %1$I._tmp_seed_group_users s
        JOIN %1$I.fw_users u ON lower(u.username) = lower(s.username)
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups g WHERE g.group_id = s.group_id)
          AND NOT EXISTS (
              SELECT 1 FROM %1$I.fw_group_has_users x
              WHERE x.group_id = s.group_id AND x.user_id = u.user_id
          )
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_grants = ROW_COUNT;

    EXECUTE format('DROP TABLE IF EXISTS %I._tmp_seed_group_users', v_schema);

    RAISE NOTICE '350: schema % — user baru %; grant grup %; password=eproc2026.',
        v_schema, v_users, v_grants;
END $$;
