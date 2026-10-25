-- =============================================================================
-- 322 — Registrasi modul paket-pengadaan-langsung
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Modul daftar paket dikunci ke metode `pengadaan-langsung`
-- (lihat skrip 321 untuk seed md_metode + md_metode_tahap).
-- Menu: section sama dengan `paket` (Semua Pengadaan); sort_order 18
-- (setelah paket-penunjukan = 17).
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/322_insert_paket-pengadaan-langsung_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_menu text;
    v_gid text;
    v_module_id text := 'paket-pengadaan-langsung';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        'SELECT menu FROM %I.fw_modules WHERE module_id = %L',
        v_schema, 'paket'
    ) INTO v_menu;
    IF v_menu IS NULL OR btrim(v_menu) = '' THEN
        v_menu := '011;Procurement;ti ti-building/';
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        ) VALUES (
            %L, 'PaketPengadaanLangsung', 'Pengadaan Langsung',
            'Daftar paket pengadaan dengan metode Pengadaan Langsung.',
            %L, 'ti ti-shopping-cart',
            1, 1, 'tabpanel', 18, NULL, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = 1,
            onmenu = 1,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
        $sql$,
        v_schema, v_module_id, v_menu
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (%L, 'data_list', 'data', 'list', 'Buka modul', 0, NOW(), NOW()),
            (%L, 'paket_list', 'paket', 'list', 'Daftar paket (filter metode tetap pengadaan-langsung)', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_module_id, v_module_id
    );

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'executive', 'pemeriksa-bast']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, %L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_module_id, v_schema, v_gid
        );
    END LOOP;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = %L
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_module_id, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'tim-pengadaan', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = %L
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_module_id, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v.group_id, %L, v.action_id, NOW(), NOW()
        FROM (VALUES
            ('executive', 'data_list'),
            ('executive', 'paket_list'),
            ('pemeriksa-bast', 'data_list'),
            ('pemeriksa-bast', 'paket_list')
        ) AS v(group_id, action_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups g WHERE g.group_id = v.group_id)
          AND EXISTS (
              SELECT 1 FROM %I.fw_actions a
              WHERE a.module_id = %L AND a.action_id = v.action_id
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_module_id, v_schema, v_schema, v_module_id
    );

    RAISE NOTICE '322: modul paket-pengadaan-langsung terdaftar (sort 18).';
END $$;
