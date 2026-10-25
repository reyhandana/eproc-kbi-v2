-- =============================================================================
-- 325 — Rename section menu Vendor → Portal Vendor
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default eproc)
--
-- Mengganti segmen nama section pada fw_modules.menu:
--   015;Vendor;…  →  015;Portal Vendor;…
-- Kode urut (015) dan ikon section tetap. RBAC tidak berubah.
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/325_menu_vendor_section_portal_vendor.sql
-- Setelah sukses: login ulang agar menu boot terbarui.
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
        SET
            menu = REPLACE(menu, '015;Vendor;', '015;Portal Vendor;'),
            updated_at = NOW()
        WHERE menu LIKE '015;Vendor;%%'
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    RAISE NOTICE '325: section Vendor → Portal Vendor (% modul) di schema %.', v_n, v_schema;
END $$;
