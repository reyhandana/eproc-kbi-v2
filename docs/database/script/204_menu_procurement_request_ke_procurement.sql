-- =============================================================================
-- 204 — Pindah Procurement Request ke section PROCUREMENT; sembunyikan Approval
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Perubahan:
--   procurement-request (+ edit) → menu 010;Procurement (sebelum Paket, sort 13)
--   procurement-request-approval → onmenu=0 (menu Approval Proc. Request nonaktif sementara)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/204_menu_procurement_request_ke_procurement.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_menu text := '010;Procurement;ti ti-building/';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── Procurement Request: pindah ke section PROCUREMENT, sebelum Paket ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L,
            sort_order = 13,
            onmenu = 1,
            active = 1,
            updated_at = NOW()
        WHERE module_id = 'procurement-request'
        $sql$,
        v_schema,
        v_menu
    );

    -- Form edit ikut section yang sama (tetap tersembunyi dari sidebar)
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L,
            sort_order = 136,
            onmenu = 0,
            active = 1,
            updated_at = NOW()
        WHERE module_id = 'procurement-request-edit'
        $sql$,
        v_schema,
        v_menu
    );

    -- Approval Proc. Request: nonaktifkan dari menu (modul tetap aktif bila dibuka nanti)
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L,
            onmenu = 0,
            updated_at = NOW()
        WHERE module_id = 'procurement-request-approval'
        $sql$,
        v_schema,
        v_menu
    );

    RAISE NOTICE '204: procurement-request → PROCUREMENT; approval onmenu=0 (schema %).', v_schema;
END $$;
