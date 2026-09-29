-- =============================================================================
-- 118 — Registrasi modul master-alur-sistem + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 029 (grup bisnis), 117 (tabel)
-- Assign: developer + admin-master-data + admin-sistem
-- Menu: Master Data, sort 133
-- Eksekusi manual user — jangan dijalankan oleh agent tanpa konfirmasi
--   ./script/run-pg-sql.sh docs/database/script/118_insert_master-alur-sistem_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'master-alur-sistem';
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
            'master-alur-sistem',
            'MasterAlurSistem',
            'Alur Sistem',
            'Atur alur persetujuan/proses berjenjang: langkah, penerima, dan alur bawaan per jenis dokumen.',
            'Master Data',
            'ti ti-route',
            1, 1, 'tabpanel', 133, NULL, NOW(), NOW()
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
            ('master-alur-sistem', 'alur_list', 'alur', 'list', 'Daftar alur', 0, NOW(), NOW()),
            ('master-alur-sistem', 'alur_insert', 'alur', 'insert', 'Tambah alur', 1, NOW(), NOW()),
            ('master-alur-sistem', 'alur_update', 'alur', 'update', 'Ubah alur', 1, NOW(), NOW()),
            ('master-alur-sistem', 'alur_delete', 'alur', 'delete', 'Hapus alur', 1, NOW(), NOW()),
            ('master-alur-sistem', 'alur_copy', 'alur', 'copy', 'Salin alur', 1, NOW(), NOW()),
            ('master-alur-sistem', 'level_list', 'level', 'list', 'Daftar langkah alur', 0, NOW(), NOW()),
            ('master-alur-sistem', 'level_insert', 'level', 'insert', 'Tambah langkah alur', 1, NOW(), NOW()),
            ('master-alur-sistem', 'level_update', 'level', 'update', 'Ubah langkah alur', 1, NOW(), NOW()),
            ('master-alur-sistem', 'level_delete', 'level', 'delete', 'Hapus langkah alur', 1, NOW(), NOW()),
            ('master-alur-sistem', 'level_reorder', 'level', 'reorder', 'Ubah urutan langkah alur', 1, NOW(), NOW()),
            ('master-alur-sistem', 'picklist_instansi', 'picklist', 'instansi', 'Pilihan instansi', 0, NOW(), NOW()),
            ('master-alur-sistem', 'picklist_jenis_dokumen', 'picklist', 'jenis_dokumen', 'Pilihan jenis dokumen', 0, NOW(), NOW()),
            ('master-alur-sistem', 'picklist_organisasi_level', 'picklist', 'organisasi_level', 'Pilihan level organisasi', 0, NOW(), NOW()),
            ('master-alur-sistem', 'picklist_organisasi', 'picklist', 'organisasi', 'Pilihan unit organisasi', 0, NOW(), NOW()),
            ('master-alur-sistem', 'picklist_jabatan', 'picklist', 'jabatan', 'Pilihan jabatan', 0, NOW(), NOW()),
            ('master-alur-sistem', 'picklist_flag', 'picklist', 'flag', 'Pilihan flag alur', 0, NOW(), NOW())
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

    RAISE NOTICE 'Modul master-alur-sistem terdaftar di schema %.', v_schema;
END $$;
