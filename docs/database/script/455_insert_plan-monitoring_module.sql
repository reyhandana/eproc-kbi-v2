-- =============================================================================
-- 455 — Registrasi modul plan-monitoring (Monitoring RUP lintas unit) + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: tabel plan / plan_item, grup tim-pengadaan
-- Assign: developer + tim-pengadaan + admin-sistem + executive
-- Menu: Planning (008), sort 121 — setelah modul plan
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/455_insert_plan-monitoring_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'plan-monitoring';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'plan-monitoring',
            'PlanMonitoring',
            'Monitoring RUP',
            'Pantau paket RUP yang sudah dikirim di seluruh instansi — filter, ringkasan, dan detail read-only untuk tim pengadaan.',
            '008;Planning;ti ti-calendar/',
            'ti ti-chart-bar',
            1, 1, 'tabpanel', 121, NULL, NOW(), NOW()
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
            ('plan-monitoring', 'data_list', 'data', 'list', 'Meta buka modul monitoring RUP', 0, NOW(), NOW()),
            ('plan-monitoring', 'user_jabatan_list', 'user', 'jabatan_list', 'Picklist jabatan aktif actor', 0, NOW(), NOW()),
            ('plan-monitoring', 'monitoring_list', 'monitoring', 'list', 'Daftar paket RUP seluruh instansi', 0, NOW(), NOW()),
            ('plan-monitoring', 'monitoring_get', 'monitoring', 'get', 'Detail paket RUP (read-only)', 0, NOW(), NOW()),
            ('plan-monitoring', 'monitoring_jenis_picklist', 'monitoring', 'jenis_picklist', 'Picklist jenis pengadaan (filter)', 0, NOW(), NOW()),
            ('plan-monitoring', 'monitoring_unit_picklist', 'monitoring', 'unit_picklist', 'Picklist unit pengusul instansi (filter)', 0, NOW(), NOW()),
            ('plan-monitoring', 'monitoring_metode_picklist', 'monitoring', 'metode_picklist', 'Picklist metode (opsional filter)', 0, NOW(), NOW())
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

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'admin-sistem', 'executive']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, %L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_mid, v_schema, v_gid
        );

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = %L
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_mid, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE 'Modul plan-monitoring terdaftar di schema %.', v_schema;
END $$;
