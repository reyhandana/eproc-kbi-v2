-- =============================================================================
-- 476 — vendor-profile-edit: ajukan peninjauan (vendor_submit)
--
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   bash ./script/run-pg-sql.sh docs/database/script/476_vendor_profile_edit_submit.sql
--
-- Dipakai tombol selesai di form profil bila pemakai adalah penyedia.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES ('vendor-profile-edit', 'vendor_submit', 'vendor', 'submit', 'Ajukan peninjauan kelengkapan penyedia', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, 'vendor-profile-edit', 'vendor_submit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
              AND EXISTS (
                    SELECT 1 FROM %I.fw_actions
                     WHERE module_id = 'vendor-profile-edit' AND action_id = 'vendor_submit'
                  )
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_gid, v_schema);
    END LOOP;

    RAISE NOTICE '476: vendor_submit untuk developer dan vendor.';
END $$;
