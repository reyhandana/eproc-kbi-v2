-- =============================================================================
-- 211 — Rename tampilan menu: procurement-request & paket
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- module_id tidak berubah; hanya fw_modules.name (label menu/tab).
--
--   procurement-request  →  Paket Pengadaan
--   paket                →  Semua Pengadaan
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/211_rename_procurement-request_paket_module_names.sql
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
        'UPDATE %I.fw_modules SET name = %L, updated_at = NOW() WHERE module_id = %L',
        v_schema, 'Paket Pengadaan', 'procurement-request'
    );
    EXECUTE format(
        'UPDATE %I.fw_modules SET name = %L, updated_at = NOW() WHERE module_id = %L',
        v_schema, 'Semua Pengadaan', 'paket'
    );

    RAISE NOTICE '211: procurement-request → Paket Pengadaan; paket → Semua Pengadaan.';
END $$;
