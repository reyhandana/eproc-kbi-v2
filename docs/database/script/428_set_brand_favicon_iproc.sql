-- =============================================================================
-- 428 — Favicon bawaan i-Proc (photo/favicon.png)
-- Target: schema = DB_PG_SCHEMA (apps/api/.env)
-- Berkas: salin apps/web/resources/img/iprocfav.png → data/app/public/photo/favicon.png
--   cp apps/web/resources/img/iprocfav.png data/app/public/photo/favicon.png
--   ./script/run-pg-sql.sh docs/database/script/428_set_brand_favicon_iproc.sql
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

    UPDATE fw_meta SET meta_value = 'photo/favicon.png', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-favicon';

    RAISE NOTICE '428: ui-favicon → photo/favicon.png (pastikan berkas favicon ada di disk publik).';
END $$;
