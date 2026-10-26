-- =============================================================================
-- 359 — Header bar putih (konfigurasi tampilan / fw_meta)
-- Target: schema = DB_PG_SCHEMA (apps/api/.env), biasanya eproc
--   ./script/run-pg-sql.sh docs/database/script/359_set_ui_header_white.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_actor text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    EXECUTE format('SET search_path TO %I', v_schema);

    SELECT user_id INTO v_actor FROM fw_users WHERE lower(username) = 'said' LIMIT 1;
    IF v_actor IS NULL THEN
        SELECT user_id INTO v_actor FROM fw_users
        ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
        LIMIT 1;
    END IF;

    UPDATE fw_meta SET meta_value = 'solid', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-header-bg-mode';
    UPDATE fw_meta SET meta_value = '#ffffff', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-header-bg';
    UPDATE fw_meta SET meta_value = '#ffffff', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-header-bg-end';
    UPDATE fw_meta SET meta_value = '180', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-header-bg-angle';
    UPDATE fw_meta SET meta_value = '#ffffff', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-header-bg-left';
    UPDATE fw_meta SET meta_value = '#181c32', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-header-text';
    UPDATE fw_meta SET meta_value = '#64748b', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-header-text-muted';
    UPDATE fw_meta SET meta_value = '#e2e8f0', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-header-border';
    UPDATE fw_meta SET meta_value = '#f1f5f9', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-header-bg-toggle';
    UPDATE fw_meta SET meta_value = '0 1px 2px rgba(15, 23, 42, 0.06)', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-header-shadow';

    RAISE NOTICE '359: ui-header → putih (solid #ffffff, teks #181c32).';
END $$;
