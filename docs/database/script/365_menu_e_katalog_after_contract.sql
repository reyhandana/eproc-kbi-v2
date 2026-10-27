-- =============================================================================
-- 365 — Section E-Katalog langsung di bawah Contract Management
--
-- Urutan section (kode menu):
--   … 012 Contract Management / Komunikasi
--   → 013 E-Katalog          (sebelumnya 016)
--   → 014 Vendor Management  (sebelumnya 013)
--   → 015 Inventory          (sebelumnya 014)
--   → 016 Portal Vendor      (sebelumnya 015)
--   → 018 Master Data / 019 Organisasi (tetap)
--
-- Geser lewat kode sementara agar tidak bentrok.
-- Schema: DB_PG_SCHEMA (apps/api/.env), biasanya eproc
--   ./script/run-pg-sql.sh docs/database/script/365_menu_e_katalog_after_contract.sql
-- Setelah eksekusi: login ulang (boot menu).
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

    -- 1) E-Katalog 016 → temp 913 (hindari bentrok saat 013/016 digeser)
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '913;E-Katalog;ti ti-shopping-cart' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '016;E-Katalog%%'
        $sql$,
        v_schema
    );

    -- 2) Portal Vendor 015 → 016
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '016;Portal Vendor;ti ti-briefcase' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '015;Portal Vendor%%'
        $sql$,
        v_schema
    );

    -- 3) Inventory 014 → 015
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '015;Inventory;ti ti-package' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '014;Inventory%%'
        $sql$,
        v_schema
    );

    -- 4) Vendor Management 013 → 014
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '014;Vendor Management;ti ti-users' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '013;Vendor Management%%'
        $sql$,
        v_schema
    );

    -- 5) E-Katalog temp 913 → 013 (tepat di bawah Contract Management 012)
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '013;E-Katalog;ti ti-shopping-cart' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '913;E-Katalog%%'
        $sql$,
        v_schema
    );

    RAISE NOTICE '365: E-Katalog=013 setelah Contract; Vendor=014; Inventory=015; Portal Vendor=016 di schema %.', v_schema;
END $$;
