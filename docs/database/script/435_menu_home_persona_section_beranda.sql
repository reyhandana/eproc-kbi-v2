-- =============================================================================
-- 435 — Pindah beranda persona ke section menu BERANDA
--
-- Target PostgreSQL:
--   host     : dari apps/api/.env (DB_HOST)
--   database : dari apps/api/.env (DB_DATABASE / DB_NAME)
--   schema   : DB_PG_SCHEMA=eproc (apps/api/.env)
--
-- Section baru (di atas 004 Penjelasan / 005 Dashboard):
--   003;BERANDA;ti ti-home/
--
-- Modul yang dipindah (menu saja; RBAC dan sort_order tidak diubah):
--   home-unit-pemohon, home-approver, home-approver-pengadaan,
--   home-legal, home-executive, home-developer, home-admin,
--   dashboard (Beranda Pengadaan), vendor-dashboard (beranda penyedia)
--
-- Analitik tetap di 005;Dashboard:
--   dashboard-eksekutif, dashboard-procurement, dashboard-permintaan,
--   dashboard-harga, dashboard-kinerja-vendor, contract-dashboard, dashboard-vendor
--
-- Idempoten: UPDATE by module_id.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit terpisah.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/435_menu_home_persona_section_beranda.sql
-- Setelah sukses: login ulang agar boot menu terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_menu text := '003;BERANDA;ti ti-home/';
    v_n int := 0;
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
        SET menu = %L, updated_at = NOW()
        WHERE module_id IN (
            'home-unit-pemohon',
            'home-approver',
            'home-approver-pengadaan',
            'home-legal',
            'home-executive',
            'home-developer',
            'home-admin',
            'dashboard',
            'vendor-dashboard'
        )
        $sql$,
        v_schema,
        v_menu
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    RAISE NOTICE '435: % modul → section BERANDA (schema %).', v_n, v_schema;
END $$;
