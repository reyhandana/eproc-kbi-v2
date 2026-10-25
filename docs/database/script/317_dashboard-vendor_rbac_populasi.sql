-- =============================================================================
-- 317 — Finalisasi dashboard-vendor sebagai statistik populasi penyedia
--
-- Target PostgreSQL:
--   host     : 127.0.0.1
--   database : integra_app
--   schema   : DB_PG_SCHEMA=eproc (apps/api/.env)
--
-- Tujuan:
--   - metadata Manajemen Penyedia pada 005;Dashboard, sort 4, tabpanel;
--   - action baca data_list, stats_summary, list_vendor;
--   - cabut seluruh grant grup vendor untuk dashboard-vendor;
--   - grant lima grup staf/pimpinan yang disetujui.
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING dan DELETE grant terarah.
-- Nomor 317 dipakai karena 315–316 sudah ditempati skrip vendor lokal.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit terpisah.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/317_dashboard-vendor_rbac_populasi.sql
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
       OR to_regclass(format('%I.fw_actions', v_schema)) IS NULL
       OR to_regclass(format('%I.fw_group_has_modules', v_schema)) IS NULL
       OR to_regclass(format('%I.fw_group_has_actions', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel framework pada schema % belum tersedia.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'dashboard-vendor',
            'DashboardVendor',
            'Manajemen Penyedia',
            'Statistik populasi penyedia terdaftar.',
            '005;Dashboard;ti ti-layout-dashboard/',
            'ti ti-building',
            1,
            1,
            'tabpanel',
            4,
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
            ('dashboard-vendor', 'data_list', 'data', 'list', 'Akses dan opsi filter statistik populasi penyedia', 0, NOW(), NOW()),
            ('dashboard-vendor', 'stats_summary', 'stats', 'summary', 'KPI, chart, peta, dan daftar pendek populasi penyedia', 0, NOW(), NOW()),
            ('dashboard-vendor', 'list_vendor', 'list', 'vendor', 'Daftar penyedia berhalaman', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- Cabut seluruh action lama maupun baru dari grup portal penyedia.
    EXECUTE format(
        'DELETE FROM %I.fw_group_has_actions WHERE group_id = %L AND module_id = %L',
        v_schema, 'vendor', 'dashboard-vendor'
    );
    EXECUTE format(
        'DELETE FROM %I.fw_group_has_modules WHERE group_id = %L AND module_id = %L',
        v_schema, 'vendor', 'dashboard-vendor'
    );

    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'tim-pengadaan',
        'admin-master-data',
        'executive',
        'admin-sistem'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'dashboard-vendor', NOW(), NOW()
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
            SELECT %L, action_row.module_id, action_row.action_id, NOW(), NOW()
            FROM %I.fw_actions action_row
            WHERE action_row.module_id = 'dashboard-vendor'
              AND action_row.action_id IN ('data_list', 'stats_summary', 'list_vendor')
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '317: dashboard-vendor populasi siap pada schema %; grup yang belum ada dilewati.', v_schema;
END $$;
