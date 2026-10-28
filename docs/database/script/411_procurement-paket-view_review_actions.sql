-- =============================================================================
-- 411 — RBAC approval_get / approval_decide pada procurement-paket-view
--        (keputusan Review Paket di tab Review detail paket)
--
-- Schema: DB_PG_SCHEMA (eproc). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/411_procurement-paket-view_review_actions.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_mid text := 'procurement-paket-view';
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    EXECUTE format('SET search_path TO %I', v_schema);

    INSERT INTO fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
    VALUES
        (v_mid, 'approval_get', 'approval', 'get', 'Muat konteks review paket (tugas milik user)', 0, NOW(), NOW()),
        (v_mid, 'approval_decide', 'approval', 'decide', 'Putuskan review paket (publish / koreksi kembali)', 1, NOW(), NOW())
    ON CONFLICT (module_id, action_id) DO UPDATE
    SET
        "option" = EXCLUDED."option",
        action = EXCLUDED.action,
        description = EXCLUDED.description,
        log = EXCLUDED.log,
        updated_at = NOW();

    FOREACH v_gid IN ARRAY ARRAY['developer', 'approver', 'tim-pengadaan', 'admin-sistem']
    LOOP
        INSERT INTO fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT v_gid, v_mid, NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM fw_groups WHERE group_id = v_gid)
        ON CONFLICT DO NOTHING;

        INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v_gid, a.module_id, a.action_id, NOW(), NOW()
        FROM fw_actions a
        WHERE a.module_id = v_mid
          AND a.action_id IN ('approval_get', 'approval_decide')
          AND EXISTS (SELECT 1 FROM fw_groups WHERE group_id = v_gid)
        ON CONFLICT DO NOTHING;
    END LOOP;

    RAISE NOTICE '411: approval_get/decide granted on procurement-paket-view.';
END $$;
