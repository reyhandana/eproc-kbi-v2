-- =============================================================================
-- 361 — Logo header/login = logo portal publik (photo/logo-*.png)
-- Target: schema = DB_PG_SCHEMA (apps/api/.env)
-- Berkas: data/app/public/photo/logo-app.png (+ login, app-short)
--   ./script/run-pg-sql.sh docs/database/script/361_set_brand_logo_portal.sql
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

    UPDATE fw_meta SET meta_value = 'photo/logo-app.png', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-logo-app';
    UPDATE fw_meta SET meta_value = 'photo/logo-app-short.png', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-logo-app-short';
    UPDATE fw_meta SET meta_value = 'photo/logo-login.png', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-logo-login';

    -- Wordmark ~650×171 → tinggi strip, lebar proporsional
    UPDATE fw_meta SET meta_value = '148px', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-logo-app-width';
    UPDATE fw_meta SET meta_value = '40px', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-logo-app-height';
    UPDATE fw_meta SET meta_value = '36px', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-logo-app-short-width';
    UPDATE fw_meta SET meta_value = '36px', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-logo-app-short-height';
    UPDATE fw_meta SET meta_value = '180px', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-logo-login-width';
    UPDATE fw_meta SET meta_value = '48px', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key = 'ui-logo-login-height';

    -- Logo sudah berisi wordmark — jangan ganda dengan teks nama app
    UPDATE fw_meta SET meta_value = 'logo-only', user_update = COALESCE(v_actor, user_update), tgl_update = NOW()
     WHERE meta_key IN ('ui-logo-app-display', 'ui-logo-login-display');

    RAISE NOTICE '361: logo app/login/short → portal wordmark (logo-only).';
END $$;
