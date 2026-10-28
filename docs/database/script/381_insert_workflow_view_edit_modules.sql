-- =============================================================================
-- 381 — Registrasi modul workflow-view + workflow-edit (onmenu=0, panel)
-- Schema: DB_PG_SCHEMA (eproc). Prasyarat: 373.
--   ./script/run-pg-sql.sh docs/database/script/381_insert_workflow_view_edit_modules.sql
-- Setelah sukses: restart API bila perlu, login ulang agar boot RBAC terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_gid text;
    v_mid text;
BEGIN
    -- ── workflow-view ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        ) VALUES (
            'workflow-view', 'WorkflowView', 'Lihat Rancangan Workflow',
            'Tampilan baca langkah dan jalur workflow berversi.',
            'Master Data', 'pi pi-eye',
            1, 0, 'panel', 134, NULL, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = 1,
            onmenu = 0,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('workflow-view', 'data_list', 'data', 'list', 'Buka layar lihat rancangan', 0, NOW(), NOW()),
            ('workflow-view', 'definition_get', 'definition', 'get', 'Detail definisi dan graf', 0, NOW(), NOW()),
            ('workflow-view', 'version_create_draft', 'version', 'create_draft', 'Buat draf dari versi terbit', 1, NOW(), NOW()),
            ('workflow-view', 'picklist_module_key', 'picklist', 'module_key', 'Pilihan modul bisnis', 0, NOW(), NOW()),
            ('workflow-view', 'picklist_node_type', 'picklist', 'node_type', 'Pilihan jenis langkah', 0, NOW(), NOW()),
            ('workflow-view', 'picklist_resolver', 'picklist', 'resolver', 'Pilihan resolver', 0, NOW(), NOW()),
            ('workflow-view', 'picklist_routing_mode', 'picklist', 'routing_mode', 'Pilihan mode routing', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            updated_at = NOW()
    $sql$, v_schema);

    -- ── workflow-edit ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        ) VALUES (
            'workflow-edit', 'WorkflowEdit', 'Ubah Rancangan Workflow',
            'Ubah langkah, jalur, dan publikasi versi workflow.',
            'Master Data', 'pi pi-pencil',
            1, 0, 'panel', 135, NULL, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = 1,
            onmenu = 0,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('workflow-edit', 'data_list', 'data', 'list', 'Buka layar ubah rancangan', 0, NOW(), NOW()),
            ('workflow-edit', 'definition_get', 'definition', 'get', 'Detail definisi dan graf', 0, NOW(), NOW()),
            ('workflow-edit', 'version_create_draft', 'version', 'create_draft', 'Buat draf dari versi terbit', 1, NOW(), NOW()),
            ('workflow-edit', 'version_publish', 'version', 'publish', 'Publikasikan draf', 1, NOW(), NOW()),
            ('workflow-edit', 'node_insert', 'node', 'insert', 'Tambah langkah', 1, NOW(), NOW()),
            ('workflow-edit', 'node_update', 'node', 'update', 'Ubah langkah', 1, NOW(), NOW()),
            ('workflow-edit', 'node_delete', 'node', 'delete', 'Hapus langkah', 1, NOW(), NOW()),
            ('workflow-edit', 'node_reorder', 'node', 'reorder', 'Urutan langkah', 1, NOW(), NOW()),
            ('workflow-edit', 'edge_insert', 'edge', 'insert', 'Tambah jalur', 1, NOW(), NOW()),
            ('workflow-edit', 'edge_update', 'edge', 'update', 'Ubah jalur', 1, NOW(), NOW()),
            ('workflow-edit', 'edge_delete', 'edge', 'delete', 'Hapus jalur', 1, NOW(), NOW()),
            ('workflow-edit', 'picklist_module_key', 'picklist', 'module_key', 'Pilihan modul bisnis', 0, NOW(), NOW()),
            ('workflow-edit', 'picklist_node_type', 'picklist', 'node_type', 'Pilihan jenis langkah', 0, NOW(), NOW()),
            ('workflow-edit', 'picklist_resolver', 'picklist', 'resolver', 'Pilihan resolver', 0, NOW(), NOW()),
            ('workflow-edit', 'picklist_routing_mode', 'picklist', 'routing_mode', 'Pilihan mode routing', 0, NOW(), NOW()),
            ('workflow-edit', 'picklist_organisasi_level', 'picklist', 'organisasi_level', 'Pilihan level organisasi', 0, NOW(), NOW()),
            ('workflow-edit', 'picklist_organisasi', 'picklist', 'organisasi', 'Pilihan unit', 0, NOW(), NOW()),
            ('workflow-edit', 'picklist_jabatan', 'picklist', 'jabatan', 'Pilihan jabatan', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            updated_at = NOW()
    $sql$, v_schema);

    -- Trim action mutasi dari katalog workflow (tetap di view/edit).
    EXECUTE format($sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE module_id = 'workflow'
          AND action_id IN (
            'version_create_draft', 'version_publish',
            'node_insert', 'node_update', 'node_delete', 'node_reorder',
            'edge_insert', 'edge_update', 'edge_delete',
            'picklist_node_type', 'picklist_resolver', 'picklist_routing_mode',
            'picklist_organisasi_level', 'picklist_organisasi', 'picklist_jabatan',
            'definition_get'
          )
    $sql$, v_schema);
    EXECUTE format($sql$
        DELETE FROM %I.fw_actions
        WHERE module_id = 'workflow'
          AND action_id IN (
            'version_create_draft', 'version_publish',
            'node_insert', 'node_update', 'node_delete', 'node_reorder',
            'edge_insert', 'edge_update', 'edge_delete',
            'picklist_node_type', 'picklist_resolver', 'picklist_routing_mode',
            'picklist_organisasi_level', 'picklist_organisasi', 'picklist_jabatan',
            'definition_get'
          )
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-master-data', 'admin-sistem']
    LOOP
        FOREACH v_mid IN ARRAY ARRAY['workflow-view', 'workflow-edit']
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
    END LOOP;

    RAISE NOTICE '381: workflow-view + workflow-edit terdaftar; action rancangan dipindah dari katalog.';
END $$;
