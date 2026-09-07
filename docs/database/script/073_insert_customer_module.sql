-- =============================================================================
-- 073 — Registrasi modul customer + RBAC (Plan 18 Fase 3)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default eproc)
--
-- module_id : customer
-- module    : Customer
--
-- Prasyarat: 029 (grup) + 072 (DDL)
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
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'customer',
            'Customer',
            'Mitra / Customer',
            'Master mitra atau pelanggan non-vendor, terpisah dari penyedia tender.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-users',
            1,
            1,
            'tabpanel',
            23,
            NULL,
            NOW(),
            NOW()
        )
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
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('customer', 'data_list', 'data', 'list', 'Akses modul customer', 0, NOW(), NOW()),
            ('customer', 'customer_list', 'customer', 'list', 'Daftar mitra/pelanggan', 0, NOW(), NOW()),
            ('customer', 'customer_get', 'customer', 'get', 'Detail mitra/pelanggan', 0, NOW(), NOW()),
            ('customer', 'customer_insert', 'customer', 'insert', 'Tambah mitra/pelanggan', 1, NOW(), NOW()),
            ('customer', 'customer_update', 'customer', 'update', 'Ubah mitra/pelanggan', 1, NOW(), NOW()),
            ('customer', 'customer_delete', 'customer', 'delete', 'Hapus mitra/pelanggan', 1, NOW(), NOW())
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

    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-sistem']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'customer', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'customer'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE 'Modul customer terdaftar di schema %.', v_schema;
END $$;
