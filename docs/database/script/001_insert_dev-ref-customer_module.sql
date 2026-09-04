-- =============================================================================
-- 001 — Registrasi modul dev-ref-customer + RBAC
-- Percontohan UI mockup-first (Customer Management: list / detail / form / order)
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
            'dev-ref-customer',
            'DevRefCustomer',
            'Customer Management (Ref UI)',
            'Modul percontohan UI mockup-first: daftar, detail, form customer, dan create order.',
            '878;Developer;pi pi-th-large|#df0c41/030;Contoh;pi pi-folder-open/',
            'ti ti-users',
            1,
            1,
            'tabpanel',
            55,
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
            ('dev-ref-customer', 'data_list', 'data', 'list', 'Akses modul / alias daftar pelanggan', 0, NOW(), NOW()),
            ('dev-ref-customer', 'customer_list', 'customer', 'list', 'Daftar pelanggan paginasi + filter', 0, NOW(), NOW()),
            ('dev-ref-customer', 'customer_stats', 'customer', 'stats', 'Kartu KPI ringkasan pelanggan', 0, NOW(), NOW()),
            ('dev-ref-customer', 'customer_get', 'customer', 'get', 'Detail pelanggan + agregat order', 0, NOW(), NOW()),
            ('dev-ref-customer', 'customer_insert', 'customer', 'insert', 'Tambah pelanggan', 1, NOW(), NOW()),
            ('dev-ref-customer', 'customer_update', 'customer', 'update', 'Ubah pelanggan', 1, NOW(), NOW()),
            ('dev-ref-customer', 'customer_delete', 'customer', 'delete', 'Hapus pelanggan', 1, NOW(), NOW()),
            ('dev-ref-customer', 'customer_picklist', 'customer', 'picklist', 'Picklist pelanggan (create order)', 0, NOW(), NOW()),
            ('dev-ref-customer', 'order_list', 'order', 'list', 'Daftar order per pelanggan', 0, NOW(), NOW()),
            ('dev-ref-customer', 'order_insert', 'order', 'insert', 'Tambah order', 1, NOW(), NOW()),
            ('dev-ref-customer', 'order_next_number', 'order', 'next_number', 'Generate nomor order berikutnya', 0, NOW(), NOW())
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
        SELECT 'developer', 'dev-ref-customer', NOW(), NOW()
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
        WHERE a.module_id = 'dev-ref-customer'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul dev-ref-customer terdaftar di schema %.', v_schema;
END $$;
