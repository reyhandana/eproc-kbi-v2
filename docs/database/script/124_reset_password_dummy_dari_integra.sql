-- =============================================================================
-- 124 — Samakan password akun dummy (dummy.*) dengan password user `integra`
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 120 (akun dummy), akun `integra` ada dan punya password
--
-- Menyalin hash password `integra` ke SEMUA akun fw_users dengan username 'dummy.%'.
-- Akun lain (termasuk integra) tidak diubah. Idempoten (aman dijalankan ulang).
--
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/124_reset_password_dummy_dari_integra.sql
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
        $sql$ UPDATE %I.fw_users SET password = %L, updated_at = NOW() WHERE username LIKE 'dummy.%%' $sql$,
        v_schema, v_hash
    );
    GET DIAGNOSTICS v_count = ROW_COUNT;

    RAISE NOTICE '124: password % akun dummy.* disamakan dengan user integra (schema %).', v_count, v_schema;
END $$;
