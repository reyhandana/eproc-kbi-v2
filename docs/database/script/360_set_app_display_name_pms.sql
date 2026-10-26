-- =============================================================================
-- 360 — Nama tampilan aplikasi: Procurement Management System
-- Target: schema = DB_PG_SCHEMA (apps/api/.env)
--   ./script/run-pg-sql.sh docs/database/script/360_set_app_display_name_pms.sql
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

    UPDATE fw_meta
       SET meta_value = 'Procurement Management System',
           user_update = COALESCE(v_actor, user_update),
           tgl_update = NOW()
     WHERE meta_key = 'ui-app-display-name';

    IF NOT FOUND THEN
        RAISE NOTICE '360: meta_key ui-app-display-name tidak ada — lewati INSERT (kelola lewat Konfigurasi Tampilan).';
    ELSE
        RAISE NOTICE '360: ui-app-display-name → Procurement Management System';
    END IF;
END $$;
