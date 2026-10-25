-- =============================================================================
-- 336 — Modul vendor-blacklist (daftar hitam penyedia)
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Prasyarat: 034, 035 (modul vendor), 335 (kolom jenis/bukti)
-- Catat/cabut : developer, tim-pengadaan
-- Baca/ekspor : developer, tim-pengadaan, admin-master-data, executive, kepatuhan
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/336_insert_vendor-blacklist_module.sql
-- Setelah sukses: login ulang agar menu dan izin termuat.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, created_at, updated_at
        )
        SELECT
            'vendor-blacklist',
            'VendorBlacklist',
            'Daftar Hitam',
            'Catat sanksi daftar hitam sementara atau permanen, lengkap dengan alasan dan bukti, serta cabut bila sudah tidak berlaku.',
            COALESCE(m.menu, '012;Vendor Management;ti ti-users/'),
            'ti ti-circle-x',
            1, 1, 'tabpanel',
            COALESCE(m.sort_order, 20) + 4,
            NOW(), NOW()
        FROM %I.fw_modules m
        WHERE m.module_id = 'vendor'
        ON CONFLICT (module_id) DO UPDATE SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = EXCLUDED.active,
            onmenu = EXCLUDED.onmenu,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, created_at, updated_at
        ) VALUES (
            'vendor-blacklist',
            'VendorBlacklist',
            'Daftar Hitam',
            'Catat sanksi daftar hitam sementara atau permanen, lengkap dengan alasan dan bukti, serta cabut bila sudah tidak berlaku.',
            '012;Vendor Management;ti ti-users/',
            'ti ti-circle-x',
            1, 1, 'tabpanel', 24, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-blacklist', 'data_list', 'data', 'list', 'Daftar hitam penyedia', 0, NOW(), NOW()),
            ('vendor-blacklist', 'blacklist_get', 'blacklist', 'get', 'Detail satu catatan daftar hitam', 0, NOW(), NOW()),
            ('vendor-blacklist', 'blacklist_export', 'blacklist', 'export', 'Ekspor daftar hitam sesuai filter', 0, NOW(), NOW()),
            ('vendor-blacklist', 'blacklist_insert', 'blacklist', 'insert', 'Catat daftar hitam', 1, NOW(), NOW()),
            ('vendor-blacklist', 'blacklist_revoke', 'blacklist', 'revoke', 'Cabut daftar hitam', 1, NOW(), NOW()),
            ('vendor-blacklist', 'blacklist_file_upload', 'blacklist', 'file_upload', 'Unggah bukti daftar hitam', 1, NOW(), NOW()),
            ('vendor-blacklist', 'vendor_picklist', 'vendor', 'picklist', 'Pilihan penyedia untuk daftar hitam', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'admin-master-data', 'executive', 'kepatuhan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'vendor-blacklist', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'vendor-blacklist'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    FOREACH v_gid IN ARRAY ARRAY['admin-master-data', 'executive', 'kepatuhan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'vendor-blacklist'
              AND a.action_id IN ('data_list', 'blacklist_get', 'blacklist_export')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '336: modul vendor-blacklist terdaftar di schema %.', v_schema;
END $$;
