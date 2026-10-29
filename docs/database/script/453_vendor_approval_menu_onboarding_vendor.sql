-- =============================================================================
-- 453 — Menu vendor-approval: Onboarding Vendor, di bawah Usulan Vendor
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- - fw_modules.name → Onboarding Vendor (judul halaman & menu)
-- - sort_order → tepat di bawah vendor-usulan (tab panel edit usulan +1 lagi)
--
-- Idempoten: UPDATE deterministik.
--   ./script/run-pg-sql.sh docs/database/script/453_vendor_approval_menu_onboarding_vendor.sql
-- Setelah sukses: login ulang agar boot menu terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_usulan_sort integer;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        SELECT sort_order FROM %I.fw_modules WHERE module_id = 'vendor-usulan' LIMIT 1
        $sql$,
        v_schema
    ) INTO v_usulan_sort;

    v_usulan_sort := COALESCE(v_usulan_sort, 19);

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules v
        SET
            name = 'Onboarding Vendor',
            description = 'Antrian persetujuan kelengkapan data penyedia sebelum masuk Manajemen Vendor.',
            menu = COALESCE(u.menu, v.menu),
            sort_order = %s + 1,
            active = 1,
            onmenu = 1,
            updated_at = NOW()
        FROM %I.fw_modules u
        WHERE v.module_id = 'vendor-approval'
          AND u.module_id = 'vendor-usulan'
        $sql$,
        v_schema,
        v_usulan_sort,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET sort_order = %s + 2,
            updated_at = NOW()
        WHERE module_id = 'vendor-usulan-edit'
        $sql$,
        v_schema,
        v_usulan_sort
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_actions
        SET description = 'Buka Onboarding Vendor',
            updated_at = NOW()
        WHERE module_id = 'vendor-approval'
          AND action_id = 'data_list'
        $sql$,
        v_schema
    );

    RAISE NOTICE '453: vendor-approval → Onboarding Vendor, sort % (schema %).', v_usulan_sort + 1, v_schema;
END $$;
