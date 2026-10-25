-- =============================================================================
-- 304 — Registrasi modul vendor-profile-edit
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- onmenu=0, onview=panel
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/304_insert_vendor-profile-edit_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, created_at, updated_at
        ) VALUES (
            'vendor-profile-edit', 'VendorProfileEdit', 'Ubah Profil', 'Form data perusahaan penyedia.',
            '015;Vendor;ti ti-briefcase/', 'pi pi-user-edit', 1, 0, 'panel', 43, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE SET
            module = EXCLUDED.module, name = EXCLUDED.name, description = EXCLUDED.description,
            menu = EXCLUDED.menu, icon = EXCLUDED.icon, active = EXCLUDED.active,
            onmenu = EXCLUDED.onmenu, onview = EXCLUDED.onview, sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-profile-edit', 'data_list', 'data', 'list', 'Buka form profil', 0, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_get', 'vendor', 'get', 'Muat data penyedia', 0, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_update', 'vendor', 'update', 'Simpan identitas', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_alamat_save', 'vendor_alamat', 'save', 'Simpan alamat', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_pic_insert', 'vendor_pic', 'insert', 'Tambah PIC', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_pic_update', 'vendor_pic', 'update', 'Ubah PIC', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_pic_delete', 'vendor_pic', 'delete', 'Hapus PIC', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_bank_insert', 'vendor_bank', 'insert', 'Tambah rekening', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_bank_update', 'vendor_bank', 'update', 'Ubah rekening', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_bank_delete', 'vendor_bank', 'delete', 'Hapus rekening', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_pengalaman_insert', 'vendor_pengalaman', 'insert', 'Tambah pengalaman', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_pengalaman_update', 'vendor_pengalaman', 'update', 'Ubah pengalaman', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_pengalaman_delete', 'vendor_pengalaman', 'delete', 'Hapus pengalaman', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_file_upload', 'vendor', 'file_upload', 'Unggah berkas profil', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'vendor-profile-edit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'vendor-profile-edit'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;
END $$;
