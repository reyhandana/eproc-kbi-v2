-- =============================================================================
-- 019 — fw-chat: action data_typing (indikator "sedang mengetik")
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default dev: fw26v2)
-- Prasyarat: modul fw-chat sudah terdaftar (018_insert_fw-chat_module.sql)
-- Idempoten: ON CONFLICT DO NOTHING
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES (
            'fw-chat',
            'data_typing',
            'data',
            'typing',
            'Sinyal sedang mengetik (realtime, tidak disimpan)',
            0,
            NOW(),
            NOW()
        )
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

    -- developer — semua action fw-chat
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', 'fw-chat', 'data_typing', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema
    );

    -- grup lain yang sudah punya data_insert fw-chat — beri data_typing juga
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT DISTINCT gha.group_id, 'fw-chat', 'data_typing', NOW(), NOW()
        FROM %I.fw_group_has_actions gha
        WHERE gha.module_id = 'fw-chat'
          AND gha.action_id = 'data_insert'
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema
    );

    RAISE NOTICE 'Action data_typing fw-chat terdaftar di schema %.', v_schema;
END $$;
