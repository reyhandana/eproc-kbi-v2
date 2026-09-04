-- =============================================================================
-- 016 — Action group_firstloadmodules (modul dev-user-group-management)
-- Picklist modul aktif untuk meta.first_load_module pada fw_groups.
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Dev lokal proyek ini : fw26v2 (samakan v_schema_default)
--
-- Prasyarat: 013_alter_fw_groups_add_meta.sql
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

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (
            module_id, action_id, option, action, description, log, created_at, updated_at
        )
        VALUES
            (
                'dev-user-group-management',
                'group_firstloadmodules',
                'group',
                'firstloadmodules',
                'Picklist modul aktif untuk First Load group (meta.first_load_module)',
                0,
                NOW(),
                NOW()
            )
        ON CONFLICT (module_id, action_id) DO NOTHING
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', 'dev-user-group-management', 'group_firstloadmodules', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT DISTINCT gha.group_id, 'dev-user-group-management', 'group_firstloadmodules', NOW(), NOW()
        FROM %I.fw_group_has_actions gha
        WHERE gha.module_id = 'dev-user-group-management'
          AND gha.action_id IN ('group_list', 'group_insert', 'group_update')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema
    );
END $$;
