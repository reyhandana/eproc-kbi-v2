-- =============================================================================
-- 274 — Ikon menu vendor-approval (Onboarding Penyedia)
--
-- ti ti-user-check tidak ada di subset tabler-icons-fw.css → ikon menu kosong.
-- Kembalikan ke ti ti-file-check (sudah di subset; ikon asli skrip 148).
--
-- Schema: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Idempoten:
--   ./script/run-pg-sql.sh docs/database/script/274_fix_vendor-approval_icon.sql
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

    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET icon = 'ti ti-file-check',
            updated_at = NOW()
        WHERE module_id = 'vendor-approval'
    $sql$, v_schema);

    RAISE NOTICE '274: vendor-approval icon → ti ti-file-check (schema %).', v_schema;
END $$;
