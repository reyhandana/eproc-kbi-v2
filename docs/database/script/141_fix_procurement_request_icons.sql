-- =============================================================================
-- 141 — Perbaiki ikon menu Procurement Request (ikon Tabler subset yang tersedia)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 139 (modul procurement-request*)
-- Penyebab: `ti-clipboard-list` dan `ti-checklist` tidak ada di subset webfont
--           (apps/web/resources/css/tabler-icons-fw.css) sehingga ikon menu kosong.
-- Idempoten: UPDATE ke nilai tetap.
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/141_fix_procurement_request_icons.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_n int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET icon = CASE module_id
                       WHEN 'procurement-request' THEN 'ti ti-clipboard'
                       WHEN 'procurement-request-approval' THEN 'ti ti-file-check'
                   END,
            updated_at = NOW()
        WHERE module_id IN ('procurement-request', 'procurement-request-approval')
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    RAISE NOTICE '141: ikon % modul Procurement Request diperbarui (schema %).', v_n, v_schema;
END $$;
