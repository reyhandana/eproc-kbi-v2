-- =============================================================================
-- 326 — Registrasi modul dashboard-kinerja-vendor
--
-- Target PostgreSQL:
--   host     : 127.0.0.1
--   database : integra_app
--   schema   : DB_PG_SCHEMA=eproc (apps/api/.env)
--
-- Menu: 005;Dashboard;ti ti-layout-dashboard/ · sort_order 7
-- Nama menu: Kinerja Penyedia
-- Action baca: data_list, stats_summary, list_ranking (log=0)
-- Grup: developer, penilai-vendor, tim-pengadaan, executive, admin-sistem, contract-owner
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit terpisah.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/326_insert_dashboard-kinerja-vendor_module.sql
-- Setelah sukses: login ulang agar menu dan izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc' -- v_schema_default; samakan dengan DB_PG_SCHEMA
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL
       OR to_regclass(format('%I.fw_actions', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel framework pada schema % belum tersedia.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'dashboard-kinerja-vendor',
            'DashboardKinerjaVendor',
            'Kinerja Penyedia',
            'Rekap predikat, indikator, dan peringkat penyedia dari penilaian yang sudah dikunci.',
            '005;Dashboard;ti ti-layout-dashboard/',
            'ti ti-star',
            1,
            1,
            'tabpanel',
            7,
            NULL,
            NOW(),
            NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET module = EXCLUDED.module,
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
        INSERT INTO %I.fw_actions (
            module_id, action_id, "option", action, description, log, created_at, updated_at
        )
        VALUES
            ('dashboard-kinerja-vendor', 'data_list', 'data', 'list', 'Akses dan opsi filter dashboard kinerja penyedia', 0, NOW(), NOW()),
            ('dashboard-kinerja-vendor', 'stats_summary', 'stats', 'summary', 'KPI, chart, daftar singkat, dan insight kinerja penyedia', 0, NOW(), NOW()),
            ('dashboard-kinerja-vendor', 'list_ranking', 'list', 'ranking', 'Peringkat penyedia berhalaman', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'penilai-vendor',
        'tim-pengadaan',
        'executive',
        'admin-sistem',
        'contract-owner'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'dashboard-kinerja-vendor', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (
                group_id, module_id, action_id, created_at, updated_at
            )
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'dashboard-kinerja-vendor'
              AND a.action_id IN ('data_list', 'stats_summary', 'list_ranking')
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '326: dashboard-kinerja-vendor terdaftar pada schema %; grup yang belum ada dilewati.', v_schema;
END $$;
