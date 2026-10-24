-- =============================================================================
-- 309 — Registrasi modul dashboard-eksekutif (Dashboard Eksekutif)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : dashboard-eksekutif
-- module    : DashboardEksekutif
--
-- Action (baca saja, log = 0):
--   data_list, stats_summary, list_aktif, list_belum_kontrak
--
-- Assign (hanya bila grup ada):
--   developer, executive, admin-sistem, tim-pengadaan → baca
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- Agent tidak menjalankan skrip ini tanpa konfirmasi eksplisit user (rule 23).
-- Eksekusi manual setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/309_insert_dashboard-eksekutif_module.sql
-- Setelah sukses: login ulang agar izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'dashboard-eksekutif',
            'DashboardEksekutif',
            'Dashboard Eksekutif',
            'Ringkasan RUP, permintaan, paket, kontrak, dan agenda pengadaan.',
            '005;Dashboard;ti ti-layout-dashboard/',
            'ti ti-chart-bar',
            1,
            1,
            'tabpanel',
            1,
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

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('dashboard-eksekutif', 'data_list', 'data', 'list', 'Akses dashboard eksekutif dan opsi filter', 0, NOW(), NOW()),
            ('dashboard-eksekutif', 'stats_summary', 'stats', 'summary', 'KPI, chart, dan daftar pendek', 0, NOW(), NOW()),
            ('dashboard-eksekutif', 'list_aktif', 'list', 'aktif', 'Daftar pengadaan aktif', 0, NOW(), NOW()),
            ('dashboard-eksekutif', 'list_belum_kontrak', 'list', 'belum_kontrak', 'Daftar penetapan yang kontraknya belum final', 0, NOW(), NOW())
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

    FOREACH v_gid IN ARRAY ARRAY['developer', 'executive', 'admin-sistem', 'tim-pengadaan']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'dashboard-eksekutif', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'dashboard-eksekutif'
              AND a.action_id IN ('data_list', 'stats_summary', 'list_aktif', 'list_belum_kontrak')
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'dashboard-eksekutif'),
            updated_at = NOW()
        WHERE group_id = 'executive'
        $sql$,
        v_schema
    );

    RAISE NOTICE '309: modul dashboard-eksekutif dicatat di schema % (grup yang belum ada dilewati).', v_schema;
END $$;
