-- =============================================================================
-- 152 — Perbaiki ikon menu dashboard-vendor (ti-smart-home tidak ada di subset Tabler → ikon kosong)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Mengganti ikon modul dan ikon grup menu "Dashboard" menjadi ti ti-layout-dashboard (ada di subset).
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/152_fix_dashboard_vendor_icon.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET icon = 'ti ti-layout-dashboard',
            menu = replace(menu, 'ti ti-smart-home', 'ti ti-layout-dashboard'),
            updated_at = NOW()
        WHERE module_id = 'dashboard-vendor'
    $sql$, v_schema);
    RAISE NOTICE '152: ikon dashboard-vendor diperbaiki (schema %).', v_schema;
END $$;
