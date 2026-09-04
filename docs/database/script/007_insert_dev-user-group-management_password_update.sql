-- =============================================================================
-- 007 — Action password_update (modul dev-user-group-management)
-- Update kata sandi menurut username / group (selaras dev-user-groups).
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
                'dev-user-group-management',
                'password_update',
                'password',
                'update',
                'Ubah kata sandi menurut username atau group',
                1,
                NOW(),
                NOW()
            )
        ON CONFLICT (module_id, action_id) DO NOTHING
        $sql$,
        v_schema
    );

    -- ── developer: selalu penuh ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', 'dev-user-group-management', 'password_update', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema
    );

    -- ── Grup yang sudah punya user_update → dapat password_update ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT DISTINCT gha.group_id, 'dev-user-group-management', 'password_update', NOW(), NOW()
        FROM %I.fw_group_has_actions gha
        WHERE gha.module_id = 'dev-user-group-management'
          AND gha.action_id = 'user_update'
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema
    );
END $$;
