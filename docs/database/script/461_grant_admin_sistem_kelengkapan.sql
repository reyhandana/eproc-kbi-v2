-- =============================================================================
-- 461 — Grup admin-sistem (akun admin_system) boleh kelengkapan dan manajemen vendor
-- Schema: DB_PG_SCHEMA (eproc). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/461_grant_admin_sistem_kelengkapan.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_mid text;
    v_gid text := 'admin-sistem';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    FOREACH v_mid IN ARRAY ARRAY['master-kelengkapan', 'master-persyaratan', 'vendor-compliance-edit', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, %L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
              AND EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid, v_schema, v_gid, v_schema, v_mid);

        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = %L
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_mid, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '461: admin-sistem mendapat kelengkapan, persyaratan, tinjauan, dan manajemen vendor.';
END $$;
