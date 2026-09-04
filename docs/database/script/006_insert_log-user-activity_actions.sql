-- =============================================================================
-- 006 — Action lengkap modul log-user-activity (KPI, detail, export, picklist)
-- Penyebab KPI 0: hanya data_list terdaftar; data_summary dll. belum ada →
--   can('data_summary') false di Vue dan authorize API 403.
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Idempoten: ON CONFLICT DO NOTHING
-- Setelah eksekusi: login ulang (atau refresh boot) agar permission terbarui
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    -- ── fw_actions ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (
            module_id, action_id, option, action, description, log, created_at, updated_at
        )
        VALUES
            (
                'log-user-activity',
                'data_list',
                'data',
                'list',
                'Daftar log aktivitas',
                0,
                NOW(),
                NOW()
            ),
            (
                'log-user-activity',
                'data_summary',
                'data',
                'summary',
                'Ringkasan KPI log aktivitas',
                0,
                NOW(),
                NOW()
            ),
            (
                'log-user-activity',
                'data_detail',
                'data',
                'detail',
                'Detail satu baris log aktivitas',
                0,
                NOW(),
                NOW()
            ),
            (
                'log-user-activity',
                'data_export',
                'data',
                'export',
                'Export CSV log aktivitas',
                0,
                NOW(),
                NOW()
            ),
            (
                'log-user-activity',
                'picklist_modules',
                'picklist',
                'modules',
                'Picklist modul untuk filter log',
                0,
                NOW(),
                NOW()
            ),
            (
                'log-user-activity',
                'picklist_actions',
                'picklist',
                'actions',
                'Picklist aksi untuk filter log',
                0,
                NOW(),
                NOW()
            ),
            (
                'log-user-activity',
                'picklist_users',
                'picklist',
                'users',
                'Picklist user untuk filter log',
                0,
                NOW(),
                NOW()
            )
        ON CONFLICT (module_id, action_id) DO NOTHING
        $sql$,
        v_schema
    );

    -- ── fw_group_has_modules (developer) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'developer', 'log-user-activity', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema
    );

    -- ── fw_group_has_actions (developer — semua action modul) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'log-user-activity'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema,
        v_schema
    );

    -- ── Grup lain yang sudah punya data_list → dapat action baru modul ini ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT DISTINCT gha.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_group_has_actions gha
        CROSS JOIN %I.fw_actions a
        WHERE gha.module_id = 'log-user-activity'
          AND gha.action_id = 'data_list'
          AND a.module_id = 'log-user-activity'
          AND a.action_id <> 'data_list'
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema,
        v_schema
    );
END $$;
