-- =============================================================================
-- 271 — Modul vendor-user (pairing fw_users ↔ vendor via vendor_user)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 034 (tabel vendor_user), 035 (modul vendor), 029 (grup bisnis)
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE
-- Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/271_insert_vendor-user_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
    v_mid text := 'vendor-user';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    -- Menu mengikuti section Vendor Management (modul vendor).
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        SELECT
            'vendor-user',
            'VendorUser',
            'User Vendor',
            'Pasangkan akun pengguna dengan penyedia (satu user multi-vendor, satu vendor multi-user).',
            COALESCE(m.menu, '012;Vendor Management;ti ti-users/'),
            'ti ti-user-plus',
            1, 1, 'tabpanel',
            COALESCE(m.sort_order, 15) + 3,
            md5(random()::text || clock_timestamp()::text),
            NOW(), NOW()
        FROM %I.fw_modules m
        WHERE m.module_id = 'vendor'
        ON CONFLICT (module_id) DO UPDATE
        SET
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

    -- Fallback bila modul vendor belum terdaftar.
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        VALUES (
            'vendor-user',
            'VendorUser',
            'User Vendor',
            'Pasangkan akun pengguna dengan penyedia (satu user multi-vendor, satu vendor multi-user).',
            '012;Vendor Management;ti ti-users/',
            'ti ti-user-plus',
            1, 1, 'tabpanel', 18,
            md5(random()::text || clock_timestamp()::text),
            NOW(), NOW()
        )
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-user', 'data_list', 'data', 'list', 'Daftar pasangan user–vendor', 0, NOW(), NOW()),
            ('vendor-user', 'data_get', 'data', 'get', 'Detail pasangan user–vendor', 0, NOW(), NOW()),
            ('vendor-user', 'data_insert', 'data', 'insert', 'Tambah pasangan (tautkan atau buat akun)', 1, NOW(), NOW()),
            ('vendor-user', 'data_update', 'data', 'update', 'Ubah peran / utama pasangan', 1, NOW(), NOW()),
            ('vendor-user', 'data_delete', 'data', 'delete', 'Lepas pasangan user–vendor', 1, NOW(), NOW()),
            ('vendor-user', 'vendor_picklist', 'vendor', 'picklist', 'Picklist penyedia untuk pairing', 0, NOW(), NOW()),
            ('vendor-user', 'user_picklist', 'user', 'picklist', 'Picklist user untuk tautkan', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-master-data', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, %L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = %L
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_mid, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '271: modul vendor-user terdaftar di schema %.', v_schema;
END $$;
