-- =============================================================================
-- 471 — Perbaiki ikon menu master-persyaratan (ti-list-check tidak ada di subset Tabler)
-- Schema: DB_PG_SCHEMA (eproc). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/471_fix_master_persyaratan_menu_icon.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET icon = 'ti ti-file-check',
            updated_at = NOW()
        WHERE module_id = 'master-persyaratan'
          AND icon = 'ti ti-list-check'
    $sql$, v_schema);

    RAISE NOTICE '471: ikon master-persyaratan → ti ti-file-check (bila masih ti-list-check).';
END $$;
