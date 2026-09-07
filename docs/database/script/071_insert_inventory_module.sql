-- =============================================================================
-- 071 — Registrasi modul inventory + grup admin-gudang + RBAC (Plan 17 Fase 3)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default eproc)
--
-- module_id : inventory
-- module    : Inventory
--
-- Prasyarat: 029 (grup bisnis) + 070 (DDL)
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

    -- grup gudang (belum ada di 029)
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_groups (group_id, name, description, level, active, created_at, updated_at)
        VALUES (
            'admin-gudang',
            'Admin Gudang',
            'Admin Gudang — master stok, mutasi, dan persetujuan permintaan inventory internal',
            0, 1, NOW(), NOW()
        )
        ON CONFLICT (group_id) DO NOTHING
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'inventory',
            'Inventory',
            'Manajemen Inventory',
            'Stok operasional internal (barang, permintaan, mutasi). Bukan pengganti usulan/paket.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-packages',
            1,
            1,
            'tabpanel',
            22,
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
            ('inventory', 'data_list', 'data', 'list', 'Akses modul + KPI stok', 0, NOW(), NOW()),
            ('inventory', 'inventory_list', 'inventory', 'list', 'Daftar barang stok', 0, NOW(), NOW()),
            ('inventory', 'inventory_get', 'inventory', 'get', 'Detail barang stok', 0, NOW(), NOW()),
            ('inventory', 'inventory_insert', 'inventory', 'insert', 'Tambah barang stok', 1, NOW(), NOW()),
            ('inventory', 'inventory_update', 'inventory', 'update', 'Ubah barang stok', 1, NOW(), NOW()),
            ('inventory', 'inventory_permintaan_list', 'inventory_permintaan', 'list', 'Daftar permintaan stok', 0, NOW(), NOW()),
            ('inventory', 'inventory_permintaan_upsert', 'inventory_permintaan', 'upsert', 'Buat/ubah/ajukan permintaan', 1, NOW(), NOW()),
            ('inventory', 'inventory_permintaan_decide', 'inventory_permintaan', 'decide', 'Setujui atau tolak permintaan', 1, NOW(), NOW()),
            ('inventory', 'inventory_mutasi_list', 'inventory_mutasi', 'list', 'Riwayat mutasi stok', 0, NOW(), NOW()),
            ('inventory', 'inventory_mutasi_insert', 'inventory_mutasi', 'insert', 'Mutasi masuk/keluar/opname', 1, NOW(), NOW())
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

    -- developer + admin-gudang: semua
    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-gudang']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'inventory', NOW(), NOW()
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
            WHERE a.module_id = 'inventory'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    -- unit-pemohon: baca + permintaan
    v_gid := 'unit-pemohon';
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, 'inventory', NOW(), NOW()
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
        WHERE a.module_id = 'inventory'
          AND a.action_id IN (
              'data_list',
              'inventory_list', 'inventory_get',
              'inventory_permintaan_list', 'inventory_permintaan_upsert',
              'inventory_mutasi_list'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_schema, v_gid
    );

    -- admin-sistem: baca
    v_gid := 'admin-sistem';
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, 'inventory', NOW(), NOW()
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
        WHERE a.module_id = 'inventory'
          AND a.action_id IN (
              'data_list',
              'inventory_list', 'inventory_get',
              'inventory_permintaan_list',
              'inventory_mutasi_list'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_schema, v_gid
    );

    RAISE NOTICE 'Modul inventory terdaftar di schema %.', v_schema;
END $$;
