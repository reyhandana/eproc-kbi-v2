-- =============================================================================
-- 033 — Registrasi modul eproc-config-engine + RBAC (Plan 04 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- module_id : eproc-config-engine
-- module    : EprocConfigEngine
--
-- Assign: developer (semua action) + admin-sistem
-- Tidak assign: admin-master-data (mutate config hanya admin-sistem + developer)
-- Prasyarat: 029 (grup bisnis) + 032 (tabel tenant_config, opsional untuk registrasi fw_*)
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE
-- Setelah eksekusi: restart API bila perlu, login ulang agar permission boot terbarui
-- Eksekusi manual user — jangan dijalankan oleh agent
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

    -- ── fw_modules ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'eproc-config-engine',
            'EprocConfigEngine',
            'Konfigurasi Mesin Pengadaan',
            'Atur jenis rencana, bentuk usulan, verifikasi vendor, pola kontrak, dan flag evaluasi per organisasi (tenant).',
            '010;E-Procurement;ti ti-building/',
            'ti ti-settings',
            1,
            1,
            'tabpanel',
            5,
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
            ('eproc-config-engine', 'data_list', 'data', 'list', 'Akses modul konfigurasi mesin pengadaan', 0, NOW(), NOW()),
            ('eproc-config-engine', 'config_get', 'config', 'get', 'Ambil konfigurasi tenant', 0, NOW(), NOW()),
            ('eproc-config-engine', 'config_update', 'config', 'update', 'Simpan konfigurasi tenant', 1, NOW(), NOW())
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

    -- ── fw_group_has_modules + fw_group_has_actions — developer, admin-sistem ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-sistem']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'eproc-config-engine', NOW(), NOW()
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
            WHERE a.module_id = 'eproc-config-engine'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE 'Modul eproc-config-engine terdaftar di schema %.', v_schema;
END $$;
