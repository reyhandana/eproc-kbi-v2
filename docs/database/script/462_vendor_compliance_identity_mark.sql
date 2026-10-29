-- =============================================================================
-- 462 — Action tandai lengkap identitas pada tinjauan kelengkapan
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/462_vendor_compliance_identity_mark.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_mid text := 'vendor-compliance-edit';
    v_gid text;
    v_groups text[] := ARRAY['developer', 'tim-pengadaan', 'admin-master-data', 'admin-sistem'];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (%L, 'identity_mark', 'identity', 'mark', 'Tandai identitas penyedia lengkap', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO NOTHING
    $sql$, v_schema, v_mid);

    FOREACH v_gid IN ARRAY v_groups LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, %L, 'identity_mark', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
              AND EXISTS (
                  SELECT 1 FROM %I.fw_actions
                  WHERE module_id = %L AND action_id = 'identity_mark'
              )
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid, v_schema, v_gid, v_schema, v_mid);
    END LOOP;

    RAISE NOTICE '462: action identity_mark pada vendor-compliance-edit.';
END $$;
