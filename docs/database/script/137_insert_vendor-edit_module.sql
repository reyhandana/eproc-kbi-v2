-- =============================================================================
-- 137 — Registrasi modul vendor-edit (form entry vendor bertab) + action baru di modul vendor
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 035 (modul vendor), 136 (tabel/kolom entry)
-- Modul     : vendor-edit (onmenu=0, onview=panel; dibuka dari modul vendor)
-- Grup      : developer, admin-master-data, tim-pengadaan, vendor (vendor: hanya data sendiri,
--             dijaga di handler)
-- Modul vendor: tambah action vendor_submit (ajukan verifikasi) dan vendor_delete (hapus draft)
--
-- Idempoten: INSERT ... ON CONFLICT
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/137_insert_vendor-edit_module.sql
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
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Modul vendor-edit: menu mengikuti modul vendor.
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'vendor-edit', 'VendorEdit', 'Tambah / Ubah Penyedia',
               'Form entry data penyedia bertab — dibuka sebagai tab dari daftar penyedia.',
               m.menu, 'ti ti-pencil', 1, 0, 'panel', COALESCE(m.sort_order, 15) + 1,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'vendor'
        ON CONFLICT (module_id) DO NOTHING
        $sql$,
        v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-edit', 'data_list', 'data', 'list', 'Buka form penyedia', 0, NOW(), NOW()),
            ('vendor-edit', 'vendor_get', 'vendor', 'get', 'Muat data penyedia untuk form', 0, NOW(), NOW()),
            ('vendor-edit', 'vendor_insert', 'vendor', 'insert', 'Buat draft penyedia', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_update', 'vendor', 'update', 'Ubah identitas penyedia', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_alamat_save', 'vendor_alamat', 'save', 'Simpan alamat kantor/gudang', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_pic_insert', 'vendor_pic', 'insert', 'Tambah PIC', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_pic_update', 'vendor_pic', 'update', 'Ubah PIC', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_pic_delete', 'vendor_pic', 'delete', 'Lepas PIC', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_dokumen_insert', 'vendor_dokumen', 'insert', 'Tambah NIB / izin / akta', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_dokumen_update', 'vendor_dokumen', 'update', 'Ubah NIB / izin / akta', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_dokumen_delete', 'vendor_dokumen', 'delete', 'Hapus NIB / izin / akta', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_pengurus_insert', 'vendor_pengurus', 'insert', 'Tambah data manajerial', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_pengurus_update', 'vendor_pengurus', 'update', 'Ubah data manajerial', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_pengurus_delete', 'vendor_pengurus', 'delete', 'Hapus data manajerial', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_bank_insert', 'vendor_bank', 'insert', 'Tambah rekening', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_bank_update', 'vendor_bank', 'update', 'Ubah rekening', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_bank_delete', 'vendor_bank', 'delete', 'Hapus rekening', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_pengalaman_insert', 'vendor_pengalaman', 'insert', 'Tambah pengalaman', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_pengalaman_update', 'vendor_pengalaman', 'update', 'Ubah pengalaman', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_pengalaman_delete', 'vendor_pengalaman', 'delete', 'Hapus pengalaman', 1, NOW(), NOW()),
            ('vendor-edit', 'vendor_kbli_picklist', 'vendor', 'kbli_picklist', 'Picklist KBLI', 0, NOW(), NOW()),
            ('vendor', 'vendor_submit', 'vendor', 'submit', 'Ajukan verifikasi penyedia', 1, NOW(), NOW()),
            ('vendor', 'vendor_delete', 'vendor', 'delete', 'Hapus penyedia draft', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
        $sql$,
        v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-master-data', 'tim-pengadaan', 'vendor']
    LOOP
        -- Akses modul vendor-edit (hanya bila modul terdaftar).
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'vendor-edit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
              AND EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = 'vendor-edit')
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid, v_schema
        );
        -- Semua action vendor-edit.
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'vendor-edit'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
              AND EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = 'vendor-edit')
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid, v_schema
        );
    END LOOP;

    -- vendor_submit: pemilik data (vendor) + internal; vendor_delete: internal saja.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-master-data', 'tim-pengadaan', 'vendor']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, 'vendor', 'vendor_submit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;
    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-master-data', 'tim-pengadaan']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, 'vendor', 'vendor_delete', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '137: modul vendor-edit + action vendor_submit/vendor_delete terdaftar (schema %).', v_schema;
END $$;
