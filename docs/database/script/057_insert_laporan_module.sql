-- =============================================================================
-- 057 — Registrasi modul laporan + RBAC (Plan 16)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- module_id : laporan
-- module    : Laporan
--
-- Tanpa tabel domain milik; hanya fw_modules / fw_actions / group assign.
-- Catatan: nomor 056 sudah dipakai dashboard-procurement.
--
-- Action IDs:
--   data_list, lap_usulan, lap_pengadaan, lap_vendor, lap_metode_jenis,
--   lap_kontrak, lap_kinerja, lap_helpdesk, lap_export
--
-- Assign: developer (semua), tim-pengadaan, executive, admin-sistem
--
-- Prasyarat: 029 (grup bisnis)
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING
-- Setelah eksekusi: restart API, login ulang
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'laporan',
            'Laporan',
            'Laporan & Rekap',
            'Rekap operasional pengadaan (usulan, paket, vendor, kontrak, kinerja, helpdesk) + ekspor CSV.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-report-analytics',
            1,
            1,
            'tabpanel',
            21,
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
            ('laporan', 'data_list', 'data', 'list', 'Akses modul laporan', 0, NOW(), NOW()),
            ('laporan', 'lap_usulan', 'lap', 'usulan', 'Rekap usulan', 0, NOW(), NOW()),
            ('laporan', 'lap_pengadaan', 'lap', 'pengadaan', 'Rekap pengadaan/paket', 0, NOW(), NOW()),
            ('laporan', 'lap_vendor', 'lap', 'vendor', 'Rekap vendor', 0, NOW(), NOW()),
            ('laporan', 'lap_metode_jenis', 'lap', 'metode_jenis', 'Matriks metode × jenis pengadaan', 0, NOW(), NOW()),
            ('laporan', 'lap_kontrak', 'lap', 'kontrak', 'Rekap kontrak', 0, NOW(), NOW()),
            ('laporan', 'lap_kinerja', 'lap', 'kinerja', 'Kinerja paket', 0, NOW(), NOW()),
            ('laporan', 'lap_helpdesk', 'lap', 'helpdesk', 'Rekap tiket helpdesk vendor', 0, NOW(), NOW()),
            ('laporan', 'lap_export', 'lap', 'export', 'Ekspor baris laporan (CSV di klien)', 0, NOW(), NOW())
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

    -- developer: semua
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'developer', 'laporan', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_schema
    );
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'laporan'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY['tim-pengadaan', 'executive', 'admin-sistem']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'laporan', NOW(), NOW()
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
            WHERE a.module_id = 'laporan'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE 'Modul laporan terdaftar di schema %.', v_schema;
END $$;
