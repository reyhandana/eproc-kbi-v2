-- =============================================================================
-- 347 — Menu stub modul E-Katalog (registrasi fw_modules + data_list + RBAC)
--
-- Target PostgreSQL:
--   host / database / schema : DB_* / DB_PG_SCHEMA di apps/api/.env
--   schema proyek ini        : eproc
--
-- Modul (onmenu=1):
--   Portal Vendor (015): vendor-katalog, vendor-katalog-penawaran, vendor-katalog-kontrak
--   E-Katalog (016)   : katalog-marketplace, katalog-review, katalog-penawaran, katalog-kontrak
--
-- DDL domain menyusul (skrip ≥348). Idempoten.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/347_insert_katalog_menu_modules.sql
-- Setelah sukses: login ulang agar menu dan izin termuat.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    r record;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    -- ── Modul Portal Vendor ──────────────────────────────────────────────────
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, created_at, updated_at
        ) VALUES
            (
                'vendor-katalog', 'VendorKatalog', 'Katalog Saya',
                'Kelola katalog produk dan jasa milik penyedia untuk ditampilkan di marketplace.',
                '015;Portal Vendor;ti ti-briefcase/', 'ti ti-tags',
                1, 1, 'tabpanel', 30, NOW(), NOW()
            ),
            (
                'vendor-katalog-penawaran', 'VendorKatalogPenawaran', 'Penawaran Katalog',
                'Inbox permintaan penawaran katalog yang ditujukan kepada penyedia Anda.',
                '015;Portal Vendor;ti ti-briefcase/', 'ti ti-receipt',
                1, 1, 'tabpanel', 31, NOW(), NOW()
            ),
            (
                'vendor-katalog-kontrak', 'VendorKatalogKontrak', 'Kontrak Katalog',
                'Kontrak yang berasal dari pembelian atau penawaran e-katalog milik penyedia Anda.',
                '015;Portal Vendor;ti ti-briefcase/', 'ti ti-file-text',
                1, 1, 'tabpanel', 32, NOW(), NOW()
            ),
            (
                'katalog-marketplace', 'KatalogMarketplace', 'Marketplace',
                'Jelajahi katalog penyedia, beli langsung, atau minta penawaran multi-vendor.',
                '016;E-Katalog;ti ti-shopping-cart/', 'ti ti-shopping-cart',
                1, 1, 'tabpanel', 10, NOW(), NOW()
            ),
            (
                'katalog-review', 'KatalogReview', 'Review Katalog',
                'Antrian peninjauan item katalog sebelum dipublikasikan ke marketplace.',
                '016;E-Katalog;ti ti-shopping-cart/', 'ti ti-file-check',
                1, 1, 'tabpanel', 20, NOW(), NOW()
            ),
            (
                'katalog-penawaran', 'KatalogPenawaran', 'Penawaran',
                'Kelola permintaan penawaran (RFQ) multi-vendor dari e-katalog.',
                '016;E-Katalog;ti ti-shopping-cart/', 'ti ti-receipt',
                1, 1, 'tabpanel', 30, NOW(), NOW()
            ),
            (
                'katalog-kontrak', 'KatalogKontrak', 'Kontrak Katalog',
                'Kontrak e-katalog dari pembelian langsung atau hasil penawaran.',
                '016;E-Katalog;ti ti-shopping-cart/', 'ti ti-file-text',
                1, 1, 'tabpanel', 40, NOW(), NOW()
            )
        ON CONFLICT (module_id) DO UPDATE SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = EXCLUDED.active,
            onmenu = EXCLUDED.onmenu,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
    $sql$, v_schema);

    -- ── Actions minimal (data_list) ──────────────────────────────────────────
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-katalog', 'data_list', 'data', 'list', 'Daftar katalog milik penyedia', 0, NOW(), NOW()),
            ('vendor-katalog-penawaran', 'data_list', 'data', 'list', 'Daftar penawaran katalog (vendor)', 0, NOW(), NOW()),
            ('vendor-katalog-kontrak', 'data_list', 'data', 'list', 'Daftar kontrak katalog (vendor)', 0, NOW(), NOW()),
            ('katalog-marketplace', 'data_list', 'data', 'list', 'Browse marketplace e-katalog', 0, NOW(), NOW()),
            ('katalog-review', 'data_list', 'data', 'list', 'Antrian review item katalog', 0, NOW(), NOW()),
            ('katalog-penawaran', 'data_list', 'data', 'list', 'Daftar penawaran katalog (pembeli)', 0, NOW(), NOW()),
            ('katalog-kontrak', 'data_list', 'data', 'list', 'Daftar kontrak katalog (pembeli)', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    -- ── Grant: developer penuh semua modul e-katalog ─────────────────────────
    FOR r IN
        SELECT unnest(ARRAY[
            'vendor-katalog',
            'vendor-katalog-penawaran',
            'vendor-katalog-kontrak',
            'katalog-marketplace',
            'katalog-review',
            'katalog-penawaran',
            'katalog-kontrak'
        ]) AS module_id
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT 'developer', %2$L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'developer')
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, r.module_id);

        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %2$L
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'developer')
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, r.module_id);
    END LOOP;

    -- ── Grant: vendor → modul Portal Vendor e-katalog ────────────────────────
    FOREACH v_gid IN ARRAY ARRAY['vendor']
    LOOP
        FOR r IN
            SELECT unnest(ARRAY[
                'vendor-katalog',
                'vendor-katalog-penawaran',
                'vendor-katalog-kontrak'
            ]) AS module_id
        LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
                SELECT %2$L, %3$L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$, v_schema, v_gid, r.module_id);

            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
                FROM %1$I.fw_actions a
                WHERE a.module_id = %3$L
                  AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, r.module_id);
        END LOOP;
    END LOOP;

    -- ── Grant: pembeli + tim → marketplace / penawaran / kontrak ─────────────
    FOREACH v_gid IN ARRAY ARRAY['unit-pemohon', 'tim-pengadaan']
    LOOP
        FOR r IN
            SELECT unnest(ARRAY[
                'katalog-marketplace',
                'katalog-penawaran',
                'katalog-kontrak'
            ]) AS module_id
        LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
                SELECT %2$L, %3$L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$, v_schema, v_gid, r.module_id);

            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
                FROM %1$I.fw_actions a
                WHERE a.module_id = %3$L
                  AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, r.module_id);
        END LOOP;
    END LOOP;

    -- ── Grant: review hanya tim-pengadaan (+ developer sudah di atas) ────────
    FOREACH v_gid IN ARRAY ARRAY['tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'katalog-review', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'katalog-review'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '347: menu stub e-katalog terdaftar di schema %', v_schema;
END $$;
