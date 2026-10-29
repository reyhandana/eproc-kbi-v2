-- =============================================================================
-- 458 — Registrasi modul plan-view (profil paket RUP) + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: modul plan, plan-monitoring, service eprocPlanService
-- Modul     : plan-view (onmenu=0, onview=panel; dibuka dari plan / plan-monitoring / request-view)
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/458_insert_plan-view_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'plan-view';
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
            'plan-view',
            'PlanView',
            'Detail Paket RUP',
            'Profil paket Rencana Umum Pengadaan — ringkasan, jadwal, persetujuan, dan aktivitas.',
            '008;Planning;ti ti-calendar/',
            'ti ti-eye',
            1, 0, 'panel', 122, NULL, NOW(), NOW()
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
            ('plan-view', 'data_list', 'data', 'list', 'Buka profil paket RUP', 0, NOW(), NOW()),
            ('plan-view', 'user_jabatan_list', 'user', 'jabatan_list', 'Picklist jabatan aktif actor', 0, NOW(), NOW()),
            ('plan-view', 'plan_get', 'plan', 'get', 'Detail paket (scope menurut modul sumber)', 0, NOW(), NOW()),
            ('plan-view', 'plan_submit', 'plan', 'submit', 'Ajukan paket dari profil', 1, NOW(), NOW()),
            ('plan-view', 'plan_delete', 'plan', 'delete', 'Hapus paket dari profil', 1, NOW(), NOW())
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

    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'unit-pemohon',
        'tim-pengadaan',
        'admin-sistem',
        'executive'
    ]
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

    RAISE NOTICE 'Modul plan-view terdaftar di schema %.', v_schema;
END $$;
