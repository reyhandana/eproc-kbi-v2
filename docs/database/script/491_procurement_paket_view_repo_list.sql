-- =============================================================================
-- 491 — RBAC repo_list pada procurement-paket-view
--        (pohon berkas repositori paket, baca-saja)
--
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   bash script/run-pg-sql.sh docs/database/script/491_procurement_paket_view_repo_list.sql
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
    VALUES ('procurement-paket-view', 'repo_list', 'repo', 'list', 'Pohon berkas repositori paket', 0, NOW(), NOW())
    ON CONFLICT (module_id, action_id) DO UPDATE
    SET
        "option" = EXCLUDED."option",
        action = EXCLUDED.action,
        description = EXCLUDED.description,
        log = EXCLUDED.log,
        updated_at = NOW();

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'approver', 'executive']
    LOOP
        INSERT INTO fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT v_gid, v_mid, NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM fw_groups WHERE group_id = v_gid)
        ON CONFLICT DO NOTHING;

        INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v_gid, v_mid, 'repo_list', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM fw_groups WHERE group_id = v_gid)
        ON CONFLICT DO NOTHING;
    END LOOP;

    -- Grup lain yang sudah boleh membuka detail paket ikut mendapat baca repositori.
    INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
    SELECT g.group_id, v_mid, 'repo_list', NOW(), NOW()
    FROM fw_group_has_actions g
    WHERE g.module_id = v_mid
      AND g.action_id = 'proc_req_get'
    ON CONFLICT DO NOTHING;

    RAISE NOTICE '491: repo_list granted on procurement-paket-view.';
END $$;
