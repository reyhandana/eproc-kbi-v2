-- =============================================================================
-- 470 — Section Vendor Management di atas Komunikasi
--
-- Sebelum (setelah 365/423):
--   012 Contract Management · 012 Komunikasi · 013 E-Katalog · 014 Vendor Management · …
--
-- Sesudah:
--   012 Contract Management · 013 Vendor Management · 014 Komunikasi
--   · 015 E-Katalog · 016 Inventory · 017 Portal Vendor · 018 Katalog Vendor
--   · 019 Master Data · 020 Organisasi
--
-- Schema: DB_PG_SCHEMA (apps/api/.env), biasanya eproc
--   ./script/run-pg-sql.sh docs/database/script/470_menu_vendor_management_above_komunikasi.sql
-- Setelah sukses: login ulang (boot menu).
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_already boolean := false;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        SELECT EXISTS (
            SELECT 1 FROM %I.fw_modules
            WHERE menu LIKE '013;Vendor Management%%'
              AND NOT EXISTS (
                  SELECT 1 FROM %I.fw_modules WHERE menu LIKE '014;Vendor Management%%'
              )
        )
        AND EXISTS (
            SELECT 1 FROM %I.fw_modules
            WHERE menu LIKE '014;Komunikasi%%'
              AND NOT EXISTS (
                  SELECT 1 FROM %I.fw_modules WHERE menu LIKE '012;Komunikasi%%'
              )
        )
        $sql$,
        v_schema, v_schema, v_schema, v_schema
    ) INTO v_already;

    IF v_already THEN
        RAISE NOTICE '470: urutan menu sudah Vendor (013) di atas Komunikasi (014) — lewati.';
        RETURN;
    END IF;

    -- Geser ke kode sementara 9xx (dari section paling bawah)
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '920;Organisasi;ti ti-sitemap' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '019;Organisasi%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '918;Master Data;ti ti-database' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '018;Master Data%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '917;Katalog Vendor;ti ti-tags' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '017;Katalog Vendor%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '916;Portal Vendor;ti ti-briefcase' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '016;Portal Vendor%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '915;Inventory;ti ti-package' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '015;Inventory%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '914;Vendor Management;ti ti-users' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '014;Vendor Management%%'
           OR menu LIKE '013;Vendor Management%%'
           OR menu LIKE '012;Vendor Management%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '913;E-Katalog;ti ti-shopping-cart' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '013;E-Katalog%%'
           OR menu LIKE '016;E-Katalog%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '912;Komunikasi;ti ti-file-text' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '012;Komunikasi%%'
        $sql$,
        v_schema
    );

    -- Slot final
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '013;Vendor Management;ti ti-users' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '914;Vendor Management%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '014;Komunikasi;ti ti-file-text' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '912;Komunikasi%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '015;E-Katalog;ti ti-shopping-cart' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '913;E-Katalog%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '016;Inventory;ti ti-package' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '915;Inventory%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '017;Portal Vendor;ti ti-briefcase' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '916;Portal Vendor%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '018;Katalog Vendor;ti ti-tags' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '917;Katalog Vendor%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '019;Master Data;ti ti-database' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '918;Master Data%%'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '020;Organisasi;ti ti-sitemap' || substring(menu from position('/' in menu)),
            updated_at = NOW()
        WHERE menu LIKE '920;Organisasi%%'
        $sql$,
        v_schema
    );

    RAISE NOTICE '470: Vendor Management=013, Komunikasi=014 (di bawah Vendor); section berikutnya digeser +1 di schema %.', v_schema;
END $$;
