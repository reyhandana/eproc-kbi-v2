-- =============================================================================
-- 302 — Salin aksi tahap penyedia ke procurement-process-vendor
--
-- Schema: DB_PG_SCHEMA (v_schema_default: eproc)
-- Kertas kerja memakai service tahap yang sama. Gerbang tahap_get/tahap_act
-- dan hak granular tahap_{kode}_* disalin dari paket-pekerjaan.
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/302_procurement-process-vendor_tahap_actions.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        SELECT 'procurement-process-vendor', action_id, "option", action, description, log, NOW(), NOW()
        FROM %I.fw_actions
        WHERE module_id = 'paket-pekerjaan' AND action_id LIKE 'tahap\_%%'
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, 'procurement-process-vendor', a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'procurement-process-vendor' AND a.action_id LIKE 'tahap\_%%'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;

    EXECUTE format($sql$
        UPDATE %I.fw_modules SET sort_order = 4, updated_at = NOW() WHERE module_id = 'paket-pekerjaan'
    $sql$, v_schema);
END $$;
