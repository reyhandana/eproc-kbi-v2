-- =============================================================================
-- 091 — Registrasi modul master-instansi + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- Assign: developer + admin-master-data + admin-sistem (semua action)
-- Prasyarat: 029 (grup bisnis) + 090 (tabel, opsional untuk registrasi fw_*)
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'master-instansi';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'master-instansi',
            'MasterInstansi',
            'Instansi',
            'Kelola instansi (akar struktur organisasi) per organisasi tenant.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-building',
            1, 1, 'tabpanel', 110, NULL, NOW(), NOW()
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
            ('master-instansi', 'data_list', 'data', 'list', 'Daftar instansi', 0, NOW(), NOW()),
            ('master-instansi', 'data_insert', 'data', 'insert', 'Tambah instansi', 1, NOW(), NOW()),
            ('master-instansi', 'data_update', 'data', 'update', 'Ubah instansi', 1, NOW(), NOW()),
            ('master-instansi', 'data_delete', 'data', 'delete', 'Hapus instansi', 1, NOW(), NOW()),
            ('master-instansi', 'picklist_level_instansi', 'picklist', 'level_instansi', 'Picklist tier instansi', 0, NOW(), NOW()),
            ('master-instansi', 'picklist_parent', 'picklist', 'parent', 'Picklist parent instansi', 0, NOW(), NOW())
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

    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-master-data', 'admin-sistem']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, %L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_mid, v_schema, v_gid
        );
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = %L
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_mid, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE 'Modul master-instansi terdaftar di schema %.', v_schema;
END $$;
