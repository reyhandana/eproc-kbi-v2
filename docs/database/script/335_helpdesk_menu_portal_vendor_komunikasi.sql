-- =============================================================================
-- 335 — Pindah menu helpdesk
--   helpdesk, helpdesk-view     → 012 Komunikasi
--   helpdesk-vendor, helpdesk-edit → 015 Portal Vendor
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Prasyarat: 334
-- Idempoten. RBAC tidak berubah.
--   ./script/run-pg-sql.sh docs/database/script/335_helpdesk_menu_portal_vendor_komunikasi.sql
-- Setelah sukses: login ulang agar menu boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET menu = '012;Komunikasi;ti ti-file-text/',
            sort_order = 23,
            updated_at = NOW()
        WHERE module_id = 'helpdesk'
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET menu = '012;Komunikasi;ti ti-file-text/',
            sort_order = 24,
            updated_at = NOW()
        WHERE module_id = 'helpdesk-view'
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET menu = '015;Portal Vendor;ti ti-briefcase/',
            sort_order = 6,
            updated_at = NOW()
        WHERE module_id = 'helpdesk-vendor'
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET menu = '015;Portal Vendor;ti ti-briefcase/',
            sort_order = 44,
            updated_at = NOW()
        WHERE module_id = 'helpdesk-edit'
    $sql$, v_schema);
END $$;
