-- =============================================================================
-- 092 — Registrasi modul master-organisasi + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Assign: developer + admin-master-data + admin-sistem
-- Prasyarat: 029 + 091 (opsional)
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'master-organisasi';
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
            'master-organisasi',
            'MasterOrganisasi',
            'Organisasi',
            'Kelola unit kerja, jabatan, dan penugasan pejabat.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-sitemap',
            1, 1, 'tabpanel', 111, NULL, NOW(), NOW()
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
            ('master-organisasi', 'data_list', 'data', 'list', 'Daftar unit kerja', 0, NOW(), NOW()),
            ('master-organisasi', 'data_insert', 'data', 'insert', 'Tambah unit kerja', 1, NOW(), NOW()),
            ('master-organisasi', 'data_update', 'data', 'update', 'Ubah unit kerja', 1, NOW(), NOW()),
            ('master-organisasi', 'data_delete', 'data', 'delete', 'Hapus unit kerja', 1, NOW(), NOW()),
            ('master-organisasi', 'jabatan_list', 'jabatan', 'list', 'Daftar jabatan per unit', 0, NOW(), NOW()),
            ('master-organisasi', 'jabatan_search', 'jabatan', 'search', 'Cari jabatan se-instansi', 0, NOW(), NOW()),
            ('master-organisasi', 'jabatan_insert', 'jabatan', 'insert', 'Tambah jabatan', 1, NOW(), NOW()),
            ('master-organisasi', 'jabatan_update', 'jabatan', 'update', 'Ubah jabatan', 1, NOW(), NOW()),
            ('master-organisasi', 'jabatan_delete', 'jabatan', 'delete', 'Hapus jabatan', 1, NOW(), NOW()),
            ('master-organisasi', 'user_jabatan_insert', 'user_jabatan', 'insert', 'Assign pejabat', 1, NOW(), NOW()),
            ('master-organisasi', 'user_jabatan_delete', 'user_jabatan', 'delete', 'Akhiri penugasan', 1, NOW(), NOW()),
            ('master-organisasi', 'picklist_instansi', 'picklist', 'instansi', 'Picklist instansi tenant', 0, NOW(), NOW()),
            ('master-organisasi', 'picklist_user_instansi', 'picklist', 'user_instansi', 'Picklist instansi actor', 0, NOW(), NOW()),
            ('master-organisasi', 'picklist_level', 'picklist', 'level', 'Picklist jenjang unit', 0, NOW(), NOW()),
            ('master-organisasi', 'picklist_parent', 'picklist', 'parent', 'Picklist unit parent', 0, NOW(), NOW()),
            ('master-organisasi', 'picklist_users', 'picklist', 'users', 'Picklist user aktif', 0, NOW(), NOW())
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

    RAISE NOTICE 'Modul master-organisasi terdaftar di schema %.', v_schema;
END $$;
