-- =============================================================================
-- 392 — Modul `dashboard`: tampil di sidebar (onmenu=1)
--
-- Konteks: skrip 378 men-set onmenu=0 (hanya first-load). Grup unit-pemohon
--   dan tim-pengadaan butuh entri menu agar beranda bisa dibuka ulang dari sidebar.
--
-- Perubahan:
--   1) fw_modules.dashboard: active=1, onmenu=1, onview=tab-no-close (tetap)
--   2) Section menu Dashboard (005) — sort_order 0 (paling atas di section)
--   3) Ikon ti ti-home; nama tampilan Beranda Pengadaan
--
-- RBAC tidak diubah (grant tetap per skrip 378 / 391).
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: UPDATE deterministik.
-- Eksekusi manual setelah konfirmasi user (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/392_dashboard_onmenu_sidebar.sql
-- Setelah sukses: login ulang agar menu boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_menu text := '005;Dashboard;ti ti-layout-dashboard/';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET
            name = 'Beranda Pengadaan',
            menu = %L,
            icon = 'ti ti-home',
            active = 1,
            onmenu = 1,
            onview = 'tab-no-close',
            sort_order = 0,
            updated_at = NOW()
        WHERE module_id = 'dashboard'
        $sql$,
        v_schema, v_menu
    );

    RAISE NOTICE '392: dashboard → onmenu=1, section Dashboard (schema %).', v_schema;
END $$;
