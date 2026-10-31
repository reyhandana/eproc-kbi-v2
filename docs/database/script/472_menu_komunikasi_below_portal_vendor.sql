-- =============================================================================
-- 472 — Section Komunikasi di bawah Portal Vendor + helpdesk penyedia di Komunikasi
--
-- Prasyarat: 470 (Vendor Management di atas Komunikasi dengan prefix 014 Komunikasi).
--
-- Sebelum (setelah 470):
--   014 Komunikasi · 015 E-Katalog · 016 Inventory · 017 Portal Vendor · …
--
-- Sesudah:
--   014 E-Katalog · 015 Inventory · 016 Portal Vendor · 017 Komunikasi · 018 Katalog Vendor · …
--
-- Modul helpdesk-vendor & helpdesk-edit (panel) ikut prefix 017 Komunikasi.
--
-- Target PostgreSQL — schema: DB_PG_SCHEMA (apps/api/.env), biasanya eproc
--   ./script/run-pg-sql.sh docs/database/script/472_menu_komunikasi_below_portal_vendor.sql
-- Setelah sukses: login ulang; jalankan 473 untuk sinkron RBAC grup vendor.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_already boolean := false;
    v_need_shift boolean := false;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        SELECT EXISTS (
            SELECT 1 FROM %I.fw_modules
            WHERE menu LIKE '016;Portal Vendor%%'
        )
        AND EXISTS (
            SELECT 1 FROM %I.fw_modules
            WHERE menu LIKE '017;Komunikasi%%'
        )
        AND NOT EXISTS (
            SELECT 1 FROM %I.fw_modules
            WHERE menu LIKE '014;Komunikasi%%'
        )
        $sql$,
        v_schema, v_schema, v_schema
    ) INTO v_already;

    IF v_already THEN
        RAISE NOTICE '472: Komunikasi sudah 017 di bawah Portal Vendor (016) — lewati geser section.';
    ELSE
        EXECUTE format(
            $sql$
            SELECT EXISTS (
                SELECT 1 FROM %I.fw_modules WHERE menu LIKE '014;Komunikasi%%'
            )
            AND EXISTS (
                SELECT 1 FROM %I.fw_modules WHERE menu LIKE '017;Portal Vendor%%'
            )
            $sql$,
            v_schema, v_schema
        ) INTO v_need_shift;

        IF NOT v_need_shift THEN
            RAISE EXCEPTION
                '472: state menu tidak dikenali. Pastikan skrip 470 sudah dijalankan (014 Komunikasi, 017 Portal Vendor).';
        END IF;

        EXECUTE format(
            $sql$
            UPDATE %I.fw_modules
            SET menu = '912;Komunikasi;ti ti-file-text' || substring(menu from position('/' in menu)),
                updated_at = NOW()
            WHERE menu LIKE '014;Komunikasi%%'
            $sql$,
            v_schema
        );

        EXECUTE format(
            $sql$
            UPDATE %I.fw_modules
            SET menu = '014;E-Katalog;ti ti-shopping-cart' || substring(menu from position('/' in menu)),
                updated_at = NOW()
            WHERE menu LIKE '015;E-Katalog%%'
            $sql$,
            v_schema
        );

        EXECUTE format(
            $sql$
            UPDATE %I.fw_modules
            SET menu = '015;Inventory;ti ti-package' || substring(menu from position('/' in menu)),
                updated_at = NOW()
            WHERE menu LIKE '016;Inventory%%'
            $sql$,
            v_schema
        );

        EXECUTE format(
            $sql$
            UPDATE %I.fw_modules
            SET menu = '016;Portal Vendor;ti ti-briefcase' || substring(menu from position('/' in menu)),
                updated_at = NOW()
            WHERE menu LIKE '017;Portal Vendor%%'
            $sql$,
            v_schema
        );

        EXECUTE format(
            $sql$
            UPDATE %I.fw_modules
            SET menu = '017;Komunikasi;ti ti-file-text' || substring(menu from position('/' in menu)),
                updated_at = NOW()
            WHERE menu LIKE '912;Komunikasi%%'
            $sql$,
            v_schema
        );

        RAISE NOTICE '472: geser section — Portal Vendor=016, Komunikasi=017 (schema %).', v_schema;
    END IF;

    -- helpdesk penyedia: dari Portal Vendor (335) ke Komunikasi
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '017;Komunikasi;ti ti-file-text/',
            sort_order = CASE module_id
                WHEN 'helpdesk-vendor' THEN 25
                WHEN 'helpdesk-edit' THEN 44
                ELSE sort_order
            END,
            updated_at = NOW()
        WHERE module_id IN ('helpdesk-vendor', 'helpdesk-edit')
          AND menu NOT LIKE '017;Komunikasi%%'
        $sql$,
        v_schema
    );

    RAISE NOTICE '472: helpdesk-vendor & helpdesk-edit memakai menu 017 Komunikasi bila belum.';
END $$;
