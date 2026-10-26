-- =============================================================================
-- 356 — Gelombang A e-katalog: modul -edit/-view + action item/review/browse
--
-- Prasyarat: 347 (menu stub), 355 (DDL).
-- Schema: DB_PG_SCHEMA (eproc). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/356_insert_katalog_wave_a_modules.sql
-- Setelah sukses: login ulang.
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
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, created_at, updated_at
        ) VALUES
            (
                'vendor-katalog-edit', 'VendorKatalogEdit', 'Ubah Katalog',
                'Form tambah atau ubah item katalog penyedia.',
                '015;Portal Vendor;ti ti-briefcase/', 'ti ti-pencil',
                1, 0, 'panel', 33, NOW(), NOW()
            ),
            (
                'vendor-katalog-view', 'VendorKatalogView', 'Detail Katalog',
                'Detail item katalog milik penyedia, termasuk riwayat status.',
                '015;Portal Vendor;ti ti-briefcase/', 'ti ti-eye',
                1, 0, 'panel', 34, NOW(), NOW()
            ),
            (
                'katalog-marketplace-view', 'KatalogMarketplaceView', 'Detail Marketplace',
                'Detail produk e-katalog: beli langsung atau minta penawaran.',
                '016;E-Katalog;ti ti-shopping-cart/', 'ti ti-eye',
                1, 0, 'panel', 11, NOW(), NOW()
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

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            -- vendor-katalog (list)
            ('vendor-katalog', 'item_list', 'item', 'list', 'Daftar item katalog milik penyedia', 0, NOW(), NOW()),
            ('vendor-katalog', 'item_submit', 'item', 'submit', 'Ajukan item ke review', 1, NOW(), NOW()),
            ('vendor-katalog', 'item_archive', 'item', 'archive', 'Arsipkan item katalog', 1, NOW(), NOW()),
            -- vendor-katalog-edit
            ('vendor-katalog-edit', 'data_list', 'data', 'list', 'Akses form katalog', 0, NOW(), NOW()),
            ('vendor-katalog-edit', 'item_get', 'item', 'get', 'Muat item untuk diubah', 0, NOW(), NOW()),
            ('vendor-katalog-edit', 'item_insert', 'item', 'insert', 'Tambah item katalog', 1, NOW(), NOW()),
            ('vendor-katalog-edit', 'item_update', 'item', 'update', 'Ubah item katalog', 1, NOW(), NOW()),
            -- vendor-katalog-view
            ('vendor-katalog-view', 'data_list', 'data', 'list', 'Akses detail katalog', 0, NOW(), NOW()),
            ('vendor-katalog-view', 'item_get', 'item', 'get', 'Detail item katalog', 0, NOW(), NOW()),
            ('vendor-katalog-view', 'item_submit', 'item', 'submit', 'Ajukan item ke review', 1, NOW(), NOW()),
            ('vendor-katalog-view', 'item_archive', 'item', 'archive', 'Arsipkan item', 1, NOW(), NOW()),
            -- marketplace
            ('katalog-marketplace', 'item_browse', 'item', 'browse', 'Jelajahi item published', 0, NOW(), NOW()),
            ('katalog-marketplace-view', 'data_list', 'data', 'list', 'Akses detail marketplace', 0, NOW(), NOW()),
            ('katalog-marketplace-view', 'item_get', 'item', 'get', 'Detail item published', 0, NOW(), NOW()),
            ('katalog-marketplace-view', 'kontrak_beli_langsung', 'kontrak', 'beli_langsung', 'Beli langsung dari harga katalog', 1, NOW(), NOW()),
            -- review
            ('katalog-review', 'item_list', 'item', 'list', 'Antrian review item', 0, NOW(), NOW()),
            ('katalog-review', 'item_get', 'item', 'get', 'Detail item untuk ditinjau', 0, NOW(), NOW()),
            ('katalog-review', 'item_approve', 'item', 'approve', 'Setujui publikasi item', 1, NOW(), NOW()),
            ('katalog-review', 'item_reject', 'item', 'reject', 'Tolak item katalog', 1, NOW(), NOW()),
            ('katalog-review', 'item_return', 'item', 'return', 'Kembalikan item ke draft', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    -- developer: semua modul wave A
    FOR r IN
        SELECT unnest(ARRAY[
            'vendor-katalog', 'vendor-katalog-edit', 'vendor-katalog-view',
            'katalog-marketplace', 'katalog-marketplace-view', 'katalog-review'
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

    -- vendor: portal katalog
    FOREACH v_gid IN ARRAY ARRAY['vendor']
    LOOP
        FOR r IN
            SELECT unnest(ARRAY[
                'vendor-katalog', 'vendor-katalog-edit', 'vendor-katalog-view'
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

    -- pembeli: marketplace (+ view)
    FOREACH v_gid IN ARRAY ARRAY['unit-pemohon', 'tim-pengadaan']
    LOOP
        FOR r IN
            SELECT unnest(ARRAY['katalog-marketplace', 'katalog-marketplace-view']) AS module_id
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

    -- review: tim-pengadaan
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

    RAISE NOTICE '356: wave A modules/actions e-katalog siap di schema %', v_schema;
END $$;
