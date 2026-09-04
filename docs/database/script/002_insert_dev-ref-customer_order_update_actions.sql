-- =============================================================================
-- 002 — Action order_get + order_update untuk modul dev-ref-customer
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default skrip: fw26v2)
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING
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
        VALUES
            ('dev-ref-customer', 'order_get', 'order', 'get', 'Detail pesanan', 0, NOW(), NOW()),
            ('dev-ref-customer', 'order_update', 'order', 'update', 'Ubah pesanan', 1, NOW(), NOW())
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

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'dev-ref-customer'
          AND a.action_id IN ('order_get', 'order_update')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Action order_get/order_update ditambahkan untuk dev-ref-customer di schema %.', v_schema;
END $$;
