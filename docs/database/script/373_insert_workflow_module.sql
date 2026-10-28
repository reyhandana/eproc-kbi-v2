-- =============================================================================
-- 373 — Registrasi modul workflow (WME Fase 1) + hapus master-alur-sistem
-- Schema: DB_PG_SCHEMA (eproc). Prasyarat: 371.
--   ./script/run-pg-sql.sh docs/database/script/373_insert_workflow_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_gid text;
    v_mid text := 'workflow';
    v_old text := 'master-alur-sistem';
BEGIN
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        ) VALUES (
            'workflow', 'Workflow', 'Workflow',
            'Katalog dan rancangan alur kerja berversi: langkah, penerima, routing, dan publikasi.',
            'Master Data', 'ti ti-route',
            1, 1, 'tabpanel', 133, NULL, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = 1,
            onmenu = 1,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
    $sql$, v_schema);

    -- Ganti action lama (alur_*/level_*) dengan kontrak WME.
    EXECUTE format('DELETE FROM %I.fw_group_has_actions WHERE module_id = %L', v_schema, v_mid);
    EXECUTE format('DELETE FROM %I.fw_actions WHERE module_id = %L', v_schema, v_mid);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('workflow', 'data_list', 'data', 'list', 'Buka katalog workflow', 0, NOW(), NOW()),
            ('workflow', 'definition_list', 'definition', 'list', 'Daftar definisi workflow', 0, NOW(), NOW()),
            ('workflow', 'definition_get', 'definition', 'get', 'Detail definisi dan versi kerja', 0, NOW(), NOW()),
            ('workflow', 'definition_insert', 'definition', 'insert', 'Tambah definisi', 1, NOW(), NOW()),
            ('workflow', 'definition_update', 'definition', 'update', 'Ubah definisi', 1, NOW(), NOW()),
            ('workflow', 'definition_delete', 'definition', 'delete', 'Hapus definisi', 1, NOW(), NOW()),
            ('workflow', 'definition_copy', 'definition', 'copy', 'Salin definisi', 1, NOW(), NOW()),
            ('workflow', 'version_create_draft', 'version', 'create_draft', 'Buat draf dari versi terbit', 1, NOW(), NOW()),
            ('workflow', 'version_publish', 'version', 'publish', 'Publikasikan versi', 1, NOW(), NOW()),
            ('workflow', 'node_insert', 'node', 'insert', 'Tambah langkah', 1, NOW(), NOW()),
            ('workflow', 'node_update', 'node', 'update', 'Ubah langkah', 1, NOW(), NOW()),
            ('workflow', 'node_delete', 'node', 'delete', 'Hapus langkah', 1, NOW(), NOW()),
            ('workflow', 'node_reorder', 'node', 'reorder', 'Urutan langkah', 1, NOW(), NOW()),
            ('workflow', 'edge_insert', 'edge', 'insert', 'Tambah jalur', 1, NOW(), NOW()),
            ('workflow', 'edge_update', 'edge', 'update', 'Ubah jalur', 1, NOW(), NOW()),
            ('workflow', 'edge_delete', 'edge', 'delete', 'Hapus jalur', 1, NOW(), NOW()),
            ('workflow', 'picklist_module_key', 'picklist', 'module_key', 'Pilihan modul bisnis', 0, NOW(), NOW()),
            ('workflow', 'picklist_node_type', 'picklist', 'node_type', 'Pilihan jenis langkah', 0, NOW(), NOW()),
            ('workflow', 'picklist_resolver', 'picklist', 'resolver', 'Pilihan resolver penerima', 0, NOW(), NOW()),
            ('workflow', 'picklist_routing_mode', 'picklist', 'routing_mode', 'Pilihan mode routing', 0, NOW(), NOW()),
            ('workflow', 'picklist_organisasi_level', 'picklist', 'organisasi_level', 'Pilihan level organisasi', 0, NOW(), NOW()),
            ('workflow', 'picklist_organisasi', 'picklist', 'organisasi', 'Pilihan unit', 0, NOW(), NOW()),
            ('workflow', 'picklist_jabatan', 'picklist', 'jabatan', 'Pilihan jabatan', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            updated_at = NOW()
    $sql$, v_schema);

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

    EXECUTE format('DELETE FROM %I.fw_group_has_actions WHERE module_id = %L', v_schema, v_old);
    EXECUTE format('DELETE FROM %I.fw_group_has_modules WHERE module_id = %L', v_schema, v_old);
    EXECUTE format('DELETE FROM %I.fw_actions WHERE module_id = %L', v_schema, v_old);
    EXECUTE format('DELETE FROM %I.fw_modules WHERE module_id = %L', v_schema, v_old);

    RAISE NOTICE '373: modul workflow (WME) terdaftar; % dihapus.', v_old;
END $$;
