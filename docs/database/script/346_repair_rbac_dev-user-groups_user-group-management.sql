-- =============================================================================
-- 346 — Perbaiki fw_actions + grant developer untuk:
--   • dev-user-groups
--   • user-group-management
--
-- Gejala: modul tampil di menu tetapi API ditolak (ERR_RBAC_403) karena
-- fw_actions hampir kosong (hanya sisa action incremental).
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: ON CONFLICT DO NOTHING
--   ./script/run-pg-sql.sh docs/database/script/346_repair_rbac_dev-user-groups_user-group-management.sql
-- Setelah sukses: login ulang / refresh boot.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    -- ── Pastikan modul ada & aktif ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET active = 1, onmenu = 1, updated_at = NOW()
        WHERE module_id IN ('dev-user-groups', 'user-group-management')
        $sql$,
        v_schema
    );

    -- ── fw_actions: dev-user-groups ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('dev-user-groups', 'data_list', 'data', 'list', 'Akses modul Dev User Groups', 0, NOW(), NOW()),
            ('dev-user-groups', 'user_list', 'user', 'list', 'Daftar pengguna', 0, NOW(), NOW()),
            ('dev-user-groups', 'user_update', 'user', 'update', 'Ubah pengguna', 1, NOW(), NOW()),
            ('dev-user-groups', 'user_delete', 'user', 'delete', 'Hapus pengguna', 1, NOW(), NOW()),
            ('dev-user-groups', 'group_list', 'group', 'list', 'Daftar grup', 0, NOW(), NOW()),
            ('dev-user-groups', 'group_insert', 'group', 'insert', 'Tambah grup', 1, NOW(), NOW()),
            ('dev-user-groups', 'group_update', 'group', 'update', 'Ubah grup', 1, NOW(), NOW()),
            ('dev-user-groups', 'group_delete', 'group', 'delete', 'Hapus grup', 1, NOW(), NOW()),
            ('dev-user-groups', 'group_adduser', 'group', 'adduser', 'Tambah anggota grup', 1, NOW(), NOW()),
            ('dev-user-groups', 'group_deluser', 'group', 'deluser', 'Hapus anggota grup', 1, NOW(), NOW()),
            ('dev-user-groups', 'group_listusers', 'group', 'listusers', 'Daftar anggota grup', 0, NOW(), NOW()),
            ('dev-user-groups', 'group_firstloadmodules', 'group', 'firstloadmodules', 'Picklist first-load modul grup', 0, NOW(), NOW()),
            ('dev-user-groups', 'password_update', 'password', 'update', 'Ubah kata sandi pengguna', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── fw_actions: user-group-management ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('user-group-management', 'data_list', 'data', 'list', 'Akses modul Pengelolaan User & Group', 0, NOW(), NOW()),
            ('user-group-management', 'stats_summary', 'stats', 'summary', 'Ringkasan KPI user/group', 0, NOW(), NOW()),
            ('user-group-management', 'user_list', 'user', 'list', 'Daftar pengguna', 0, NOW(), NOW()),
            ('user-group-management', 'user_get', 'user', 'get', 'Detail pengguna', 0, NOW(), NOW()),
            ('user-group-management', 'user_update', 'user', 'update', 'Ubah pengguna', 1, NOW(), NOW()),
            ('user-group-management', 'user_delete', 'user', 'delete', 'Hapus pengguna', 1, NOW(), NOW()),
            ('user-group-management', 'user_activate', 'user', 'activate', 'Aktif/nonaktif pengguna', 1, NOW(), NOW()),
            ('user-group-management', 'user_setgroups', 'user', 'setgroups', 'Set keanggotaan grup pengguna', 1, NOW(), NOW()),
            ('user-group-management', 'user_export', 'user', 'export', 'Ekspor daftar pengguna', 0, NOW(), NOW()),
            ('user-group-management', 'user_firstloadmodules', 'user', 'firstloadmodules', 'Picklist first-load modul user', 0, NOW(), NOW()),
            ('user-group-management', 'user_otoritas', 'user', 'otoritas', 'Ringkasan otoritas efektif pengguna', 0, NOW(), NOW()),
            ('user-group-management', 'group_list', 'group', 'list', 'Daftar grup', 0, NOW(), NOW()),
            ('user-group-management', 'group_insert', 'group', 'insert', 'Tambah grup', 1, NOW(), NOW()),
            ('user-group-management', 'group_update', 'group', 'update', 'Ubah grup', 1, NOW(), NOW()),
            ('user-group-management', 'group_delete', 'group', 'delete', 'Hapus grup', 1, NOW(), NOW()),
            ('user-group-management', 'group_modules', 'group', 'modules', 'Daftar modul/action grup', 0, NOW(), NOW()),
            ('user-group-management', 'group_savemodules', 'group', 'savemodules', 'Simpan hak modul/action grup', 1, NOW(), NOW()),
            ('user-group-management', 'group_otoritas', 'group', 'otoritas', 'Ringkasan otoritas grup', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── fw_group_has_modules — developer ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'developer', m.module_id, NOW(), NOW()
        FROM (VALUES ('dev-user-groups'), ('user-group-management')) AS m(module_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_schema
    );

    -- ── fw_group_has_actions — semua action modul untuk developer ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id IN ('dev-user-groups', 'user-group-management')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE '346: fw_actions + grant developer dipulihkan untuk dev-user-groups & user-group-management (schema %).', v_schema;
END $$;
