-- =============================================================================
-- 010 — Registrasi modul dev-ref-sebaran-customer + RBAC
-- Peta sebaran titik lokasi customer + heatmap jumlah order
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE
-- Setelah eksekusi: restart API bila perlu, login ulang agar permission boot terbarui
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    -- ── fw_modules ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'dev-ref-sebaran-customer',
            'DevRefSebaranCustomer',
            'Sebaran Customer Indonesia (Peta)',
            'Modul percontohan peta sebaran lokasi pelanggan di wilayah Indonesia: titik marker + popup info, filter kota, dan heatmap jumlah order.',
            '878;Developer;pi pi-th-large|#df0c41/030;Contoh;pi pi-folder-open/',
            'ti ti-map-pin',
            1,
            1,
            'tabpanel',
            56,
            NULL,
            NOW(),
            NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET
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
        $sql$,
        v_schema
    );

    -- ── fw_actions ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('dev-ref-sebaran-customer', 'data_list', 'data', 'list', 'Akses modul / alias ringkasan peta', 0, NOW(), NOW()),
            ('dev-ref-sebaran-customer', 'map_points', 'map', 'points', 'Ringkasan peta + cluster kota Indonesia', 0, NOW(), NOW()),
            ('dev-ref-sebaran-customer', 'map_options', 'map', 'options', 'Opsi filter provinsi/kota Indonesia', 0, NOW(), NOW()),
            ('dev-ref-sebaran-customer', 'stats_summary', 'stats', 'summary', 'KPI + chart dashboard sebaran', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── fw_group_has_modules — developer ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'developer', 'dev-ref-sebaran-customer', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_schema
    );

    -- ── fw_group_has_actions — semua action untuk developer ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'dev-ref-sebaran-customer'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul dev-ref-sebaran-customer terdaftar di schema %.', v_schema;
END $$;
