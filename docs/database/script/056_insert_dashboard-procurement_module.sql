-- =============================================================================
-- 056 — Registrasi modul dashboard-procurement + RBAC (Plan 15)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- module_id : dashboard-procurement
-- module    : DashboardProcurement
--
-- Catatan: sengaja BUKAN module_id `dashboard` (sudah dipakai FW welcome).
-- Tanpa tabel domain milik; hanya fw_modules / fw_actions / group assign.
--
-- Action IDs:
--   data_list, dash_procurement, dash_vendor, dash_user,
--   dash_executive, dash_pending_approval
--
-- Assign:
--   developer         → semua
--   tim-pengadaan     → data_list + procurement + user + vendor + pending
--   tim-pemeriksa     → data_list + procurement + pending
--   admin-sistem      → semua kecuali batasan vendor own-data di handler
--   admin-master-data → data_list + procurement + pending
--   executive         → data_list + executive + pending
--   vendor            → data_list + dash_vendor (+ pending opsional tidak)
--
-- Prasyarat: 029 (grup bisnis)
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING
-- Setelah eksekusi: restart API, login ulang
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
            'dashboard-procurement',
            'DashboardProcurement',
            'Dashboard Pengadaan',
            'Dashboard persona pengadaan, vendor, PIC, eksekutif, dan Pending Approval lintas dokumen.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-layout-dashboard',
            1,
            1,
            'tabpanel',
            20,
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
            ('dashboard-procurement', 'data_list', 'data', 'list', 'Akses modul dashboard pengadaan', 0, NOW(), NOW()),
            ('dashboard-procurement', 'dash_procurement', 'dash', 'procurement', 'KPI dashboard procurement', 0, NOW(), NOW()),
            ('dashboard-procurement', 'dash_vendor', 'dash', 'vendor', 'KPI dashboard vendor', 0, NOW(), NOW()),
            ('dashboard-procurement', 'dash_user', 'dash', 'user', 'KPI dashboard user/PIC', 0, NOW(), NOW()),
            ('dashboard-procurement', 'dash_executive', 'dash', 'executive', 'KPI dashboard eksekutif', 0, NOW(), NOW()),
            ('dashboard-procurement', 'dash_pending_approval', 'dash', 'pending_approval', 'Antrian Pending Approval user login', 0, NOW(), NOW())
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

    -- developer: semua action
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = v_schema AND c.relname = 'fw_groups') THEN
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT 'developer', 'dashboard-procurement', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_schema
        );
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'dashboard-procurement'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_schema, v_schema
        );
    END IF;

    -- tim-pengadaan
    v_gid := 'tim-pengadaan';
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, 'dashboard-procurement', NOW(), NOW()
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
        WHERE a.module_id = 'dashboard-procurement'
          AND a.action_id IN ('data_list', 'dash_procurement', 'dash_vendor', 'dash_user', 'dash_pending_approval')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_schema, v_gid
    );

    -- tim-pemeriksa
    v_gid := 'tim-pemeriksa';
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, 'dashboard-procurement', NOW(), NOW()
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
        WHERE a.module_id = 'dashboard-procurement'
          AND a.action_id IN ('data_list', 'dash_procurement', 'dash_pending_approval')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_schema, v_gid
    );

    -- admin-sistem: semua
    v_gid := 'admin-sistem';
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, 'dashboard-procurement', NOW(), NOW()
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
        WHERE a.module_id = 'dashboard-procurement'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_schema, v_gid
    );

    -- admin-master-data
    v_gid := 'admin-master-data';
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, 'dashboard-procurement', NOW(), NOW()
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
        WHERE a.module_id = 'dashboard-procurement'
          AND a.action_id IN ('data_list', 'dash_procurement', 'dash_pending_approval')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_schema, v_gid
    );

    -- executive
    v_gid := 'executive';
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, 'dashboard-procurement', NOW(), NOW()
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
        WHERE a.module_id = 'dashboard-procurement'
          AND a.action_id IN ('data_list', 'dash_executive', 'dash_pending_approval')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_schema, v_gid
    );

    -- vendor: only data_list + dash_vendor
    v_gid := 'vendor';
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, 'dashboard-procurement', NOW(), NOW()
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
        WHERE a.module_id = 'dashboard-procurement'
          AND a.action_id IN ('data_list', 'dash_vendor')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_schema, v_gid
    );

    RAISE NOTICE 'Modul dashboard-procurement terdaftar di schema %.', v_schema;
END $$;
