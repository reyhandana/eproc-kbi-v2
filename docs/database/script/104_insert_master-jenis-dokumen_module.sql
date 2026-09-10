-- =============================================================================
-- 104 — Registrasi modul master-jenis-dokumen + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 029 (grup bisnis), 103 (tabel)
-- Assign: developer + admin-master-data + admin-sistem
-- Menu: Master Data, sort 131
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'master-jenis-dokumen';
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
            'master-jenis-dokumen',
            'MasterJenisDokumen',
            'Jenis Dokumen',
            'Katalog jenis dokumen dan flag pemakaian (required per flag).',
            'Master Data',
            'ti ti-file-text',
            1, 1, 'tabpanel', 131, NULL, NOW(), NOW()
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
            ('master-jenis-dokumen', 'data_list', 'data', 'list', 'Akses modul jenis dokumen', 0, NOW(), NOW()),
            ('master-jenis-dokumen', 'jenis_dokumen_list', 'jenis_dokumen', 'list', 'Daftar jenis dokumen', 0, NOW(), NOW()),
            ('master-jenis-dokumen', 'jenis_dokumen_insert', 'jenis_dokumen', 'insert', 'Tambah jenis dokumen', 1, NOW(), NOW()),
            ('master-jenis-dokumen', 'jenis_dokumen_update', 'jenis_dokumen', 'update', 'Ubah jenis dokumen', 1, NOW(), NOW()),
            ('master-jenis-dokumen', 'jenis_dokumen_delete', 'jenis_dokumen', 'delete', 'Hapus jenis dokumen', 1, NOW(), NOW()),
            ('master-jenis-dokumen', 'jenis_dokumen_flag_list', 'jenis_dokumen_flag', 'list', 'Daftar flag jenis dokumen', 0, NOW(), NOW()),
            ('master-jenis-dokumen', 'jenis_dokumen_flag_insert', 'jenis_dokumen_flag', 'insert', 'Tambah flag jenis dokumen', 1, NOW(), NOW()),
            ('master-jenis-dokumen', 'jenis_dokumen_flag_update', 'jenis_dokumen_flag', 'update', 'Ubah flag jenis dokumen', 1, NOW(), NOW()),
            ('master-jenis-dokumen', 'jenis_dokumen_flag_delete', 'jenis_dokumen_flag', 'delete', 'Hapus flag jenis dokumen', 1, NOW(), NOW())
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

    RAISE NOTICE 'Modul master-jenis-dokumen terdaftar di schema %.', v_schema;
END $$;
