-- =============================================================================
-- 312 — Satukan modul dashboard produk ke section menu Dashboard
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- Memindahkan menu (bukan mengubah action/RBAC):
--   dashboard-eksekutif   → 005;Dashboard  sort 1
--   dashboard-procurement → 005;Dashboard  sort 2
--   contract-dashboard    → 005;Dashboard  sort 3
--   dashboard-vendor      → 005;Dashboard  sort 4
--
-- Tidak diubah:
--   vendor-dashboard  — beranda akun penyedia (section Vendor)
--   dashboard         — welcome FW (onmenu=0)
--   dev-ref-dashboard-customer — contoh Developer
--
-- Agent tidak menjalankan skrip ini tanpa konfirmasi eksplisit user (rule 23).
-- Eksekusi manual setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/312_menu_dashboard_section_unify.sql
-- Setelah sukses: login ulang agar menu boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_menu text := '005;Dashboard;ti ti-layout-dashboard/';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L,
            sort_order = 1,
            onmenu = 1,
            active = 1,
            updated_at = NOW()
        WHERE module_id = 'dashboard-eksekutif'
        $sql$,
        v_schema, v_menu
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L,
            sort_order = 2,
            onmenu = 1,
            active = 1,
            updated_at = NOW()
        WHERE module_id = 'dashboard-procurement'
        $sql$,
        v_schema, v_menu
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L,
            sort_order = 3,
            onmenu = 1,
            active = 1,
            updated_at = NOW()
        WHERE module_id = 'contract-dashboard'
        $sql$,
        v_schema, v_menu
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L,
            sort_order = 4,
            onmenu = 1,
            active = 1,
            updated_at = NOW()
        WHERE module_id = 'dashboard-vendor'
        $sql$,
        v_schema, v_menu
    );

    RAISE NOTICE '312: dashboard produk digabung ke section Dashboard (%) di schema %.', v_menu, v_schema;
END $$;
