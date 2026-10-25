-- =============================================================================
-- 326 — Ganti nama tampilan dashboard-vendor → Dashboard Penyedia
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default eproc)
--
-- Hanya mengubah fw_modules.name (module_id tetap dashboard-vendor).
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/326_rename_dashboard-vendor_name.sql
-- Setelah sukses: login ulang agar label menu/tab terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET name = 'Dashboard Penyedia',
            updated_at = NOW()
        WHERE module_id = 'dashboard-vendor'
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    IF v_n = 0 THEN
        RAISE NOTICE '326: modul dashboard-vendor tidak ditemukan di schema %.', v_schema;
    ELSE
        RAISE NOTICE '326: name dashboard-vendor → Dashboard Penyedia di schema %.', v_schema;
    END IF;
END $$;
