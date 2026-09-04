-- =============================================================================
-- 005 — Action user_otoritas & group_otoritas (modul user-group-management)
-- Diperlukan middleware RBAC dispatcher (option_action) sebelum handler.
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
                'user-group-management',
                'user_otoritas',
                'user',
                'otoritas',
                'Lihat ringkasan otoritas efektif pengguna',
                0,
                NOW(),
                NOW()
            ),
            (
                'user-group-management',
                'group_otoritas',
                'group',
                'otoritas',
                'Lihat ringkasan otoritas modul/action group',
                0,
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
        SELECT 'developer', 'user-group-management', x.action_id, NOW(), NOW()
        FROM (VALUES ('user_otoritas'), ('group_otoritas')) AS x(action_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema
    );

    -- ── Grup yang sudah punya user_list → dapat user_otoritas ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT DISTINCT gha.group_id, 'user-group-management', 'user_otoritas', NOW(), NOW()
        FROM %I.fw_group_has_actions gha
        WHERE gha.module_id = 'user-group-management'
          AND gha.action_id = 'user_list'
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema
    );

    -- ── Grup yang sudah punya group_list → dapat group_otoritas ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT DISTINCT gha.group_id, 'user-group-management', 'group_otoritas', NOW(), NOW()
        FROM %I.fw_group_has_actions gha
        WHERE gha.module_id = 'user-group-management'
          AND gha.action_id = 'group_list'
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema
    );
END $$;
