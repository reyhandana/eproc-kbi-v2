-- =============================================================================
-- 268 — Hapus registrasi modul vendor-bidding (portal daftar Bidding vendor)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Alasan  : Portal diganti kertas kerja procurement-process-vendor + panel
--           inline paket-pekerjaan. Form kirim tetap di vendor-bidding-edit.
-- Prasyarat: 265 (registrasi); folder apps/mod/vendor-bidding sudah dihapus.
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/268_drop_vendor-bidding_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mid text := 'vendor-bidding';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$ DELETE FROM %I.fw_group_has_actions WHERE module_id = %L $sql$, v_schema, v_mid);
    EXECUTE format($sql$ DELETE FROM %I.fw_group_has_modules WHERE module_id = %L $sql$, v_schema, v_mid);
    EXECUTE format($sql$ DELETE FROM %I.fw_user_has_actions WHERE module_id = %L $sql$, v_schema, v_mid);
    EXECUTE format($sql$ DELETE FROM %I.fw_user_has_modules WHERE module_id = %L $sql$, v_schema, v_mid);
    EXECUTE format($sql$ DELETE FROM %I.fw_actions WHERE module_id = %L $sql$, v_schema, v_mid);
    EXECUTE format($sql$ DELETE FROM %I.fw_modules WHERE module_id = %L $sql$, v_schema, v_mid);
END $$;
