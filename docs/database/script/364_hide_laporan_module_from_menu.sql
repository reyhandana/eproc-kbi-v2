-- =============================================================================
-- 364 — Sembunyikan modul laporan (Laporan & Rekap) dari menu
-- Sementara: onmenu = 0 (kode modul tetap ada; bisa dibuka lagi nanti).
--
-- Schema: DB_PG_SCHEMA di apps/api/.env (proyek ini: eproc)
--   ./script/run-pg-sql.sh docs/database/script/364_hide_laporan_module_from_menu.sql
-- Setelah eksekusi: login ulang (boot menu).
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET onmenu = 0, updated_at = NOW()
        WHERE module_id = 'laporan'
        $sql$,
        v_schema
    );

    RAISE NOTICE 'Modul laporan: onmenu=0 (disembunyikan dari menu) di schema %.', v_schema;
END $$;
