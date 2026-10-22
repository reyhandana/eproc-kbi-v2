-- =============================================================================
-- 224 — Action proc_req_publish (langsung / terjadwal)
--
-- Modul : procurement-request, procurement-paket-view
-- Grup  : developer + tim-pengadaan
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/224_insert_proc_req_publish_action.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mod text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('procurement-request', 'proc_req_publish', 'proc_req', 'publish', 'Umumkan paket (langsung atau terjadwal)', 1, NOW(), NOW()),
            ('procurement-paket-view', 'proc_req_publish', 'proc_req', 'publish', 'Umumkan paket dari detail (langsung atau terjadwal)', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        FOREACH v_mod IN ARRAY ARRAY['procurement-request', 'procurement-paket-view']
        LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %2$L, %3$L, 'proc_req_publish', NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                  AND EXISTS (SELECT 1 FROM %1$I.fw_actions WHERE module_id = %3$L AND action_id = 'proc_req_publish')
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, v_mod);
        END LOOP;
    END LOOP;
END $$;
