-- =============================================================================
-- 437 — Nama tampilan aplikasi: EPROC (ganti Procurement Management System)
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: UPDATE meta ui-app-display-name bila ada.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/437_set_app_display_name_eproc.sql
-- Setelah sukses: refresh halaman / login ulang agar boot branding terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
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
       SET meta_value = 'EPROC',
           user_update = COALESCE(v_actor, user_update),
           tgl_update = NOW()
     WHERE meta_key = 'ui-app-display-name';

    IF NOT FOUND THEN
        RAISE NOTICE '437: meta_key ui-app-display-name tidak ada — lewati (kelola lewat Konfigurasi Tampilan).';
    ELSE
        RAISE NOTICE '437: ui-app-display-name → EPROC (schema %).', v_schema;
    END IF;
END $$;
