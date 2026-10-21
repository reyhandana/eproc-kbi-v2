-- =============================================================================
-- 196 — Menu: Planning (RUP), Pre Procurement di atas Procurement
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Urutan section (nomor path):
--   008 Planning          — modul plan (RUP) tampil lagi (onmenu = 1)
--   009 Pre Procurement   — naik ke atas Procurement
--   010 Procurement       — rename dari E-Procurement (ikon section tetap)
-- Procurement Stage tetap 010 (di bawah Procurement karena urutan nama).
-- plan-edit ikut section Planning, tetap tersembunyi dari sidebar.
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/196_menu_planning_procurement.sql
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

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '010;Procurement;ti ti-building/',
            updated_at = NOW()
        WHERE menu LIKE '010;E-Procurement%%'
           OR menu = '010;Procurement;ti ti-building/'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '009;Pre Procurement;ti ti-clipboard/',
            updated_at = NOW()
        WHERE menu LIKE '011;Pre Procurement%%'
          AND module_id NOT IN ('plan', 'plan-edit')
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '008;Planning;ti ti-calendar/',
            onmenu = 1,
            updated_at = NOW()
        WHERE module_id = 'plan'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '008;Planning;ti ti-calendar/',
            updated_at = NOW()
        WHERE module_id = 'plan-edit'
        $sql$,
        v_schema
    );

    RAISE NOTICE '196: menu Planning / Pre Procurement / Procurement diperbarui (schema %).', v_schema;
END $$;
