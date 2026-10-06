-- =============================================================================
-- 126 — Samakan password SEMUA akun dengan password user `integra`
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: akun `integra` ada dan punya password
--
-- PERINGATAN: menimpa password SEMUA akun fw_users kecuali `integra` sendiri
-- (akun asli, admin, dan dummy). Password lama tidak dapat dipulihkan dari skrip ini.
-- Gunakan hanya di lingkungan dev/demo.
--
-- Idempoten (aman diulang). Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/126_reset_password_semua_dari_integra.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_hash text;
    v_count int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$ SELECT password FROM %I.fw_users WHERE username = 'integra' $sql$, v_schema) INTO v_hash;
    IF v_hash IS NULL OR v_hash = '' THEN
        RAISE EXCEPTION 'Akun integra tidak ditemukan / tanpa password di schema %.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ UPDATE %I.fw_users SET password = %L, updated_at = NOW() WHERE username <> 'integra' $sql$,
        v_schema, v_hash
    );
    GET DIAGNOSTICS v_count = ROW_COUNT;

    RAISE NOTICE '126: password % akun disamakan dengan user integra (schema %).', v_count, v_schema;
END $$;
