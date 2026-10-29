-- =============================================================================
-- 464 — vendor-profile-edit: aksi staff (langsung) + cabut modul vendor-edit
--
-- Schema: DB_PG_SCHEMA (apps/api/.env), default eproc
-- staff_* : tim pengadaan / admin menyimpan langsung (versi + riwayat tetap)
-- vendor_* : penyedia, masuk alur tinjauan
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/464_vendor_profile_edit_staff_retire_vendor_edit.sql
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
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-profile-edit', 'staff_insert', 'staff', 'insert', 'Buat draft penyedia (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_update', 'staff', 'update', 'Simpan identitas tanpa alur tinjauan', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_alamat_save', 'staff_alamat', 'save', 'Simpan alamat (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_pic_insert', 'staff_pic', 'insert', 'Tambah PIC (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_pic_update', 'staff_pic', 'update', 'Ubah PIC (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_pic_delete', 'staff_pic', 'delete', 'Hapus PIC (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_dokumen_insert', 'staff_dokumen', 'insert', 'Tambah dokumen (langsung, versi tersimpan)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_dokumen_update', 'staff_dokumen', 'update', 'Ubah dokumen (langsung, versi tersimpan)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_dokumen_delete', 'staff_dokumen', 'delete', 'Hapus dokumen (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_pengurus_insert', 'staff_pengurus', 'insert', 'Tambah manajerial (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_pengurus_update', 'staff_pengurus', 'update', 'Ubah manajerial (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_pengurus_delete', 'staff_pengurus', 'delete', 'Hapus manajerial (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_bank_insert', 'staff_bank', 'insert', 'Tambah rekening (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_bank_update', 'staff_bank', 'update', 'Ubah rekening (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_bank_delete', 'staff_bank', 'delete', 'Hapus rekening (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_pengalaman_insert', 'staff_pengalaman', 'insert', 'Tambah pengalaman (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_pengalaman_update', 'staff_pengalaman', 'update', 'Ubah pengalaman (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_pengalaman_delete', 'staff_pengalaman', 'delete', 'Hapus pengalaman (langsung)', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'staff_file_upload', 'staff', 'file_upload', 'Unggah berkas (langsung)', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'admin-master-data', 'admin-sistem']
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
              AND (
                    a.action_id LIKE 'staff\_%%' ESCAPE '\'
                    OR a.action_id IN ('data_list', 'vendor_get', 'vendor_kbli_picklist')
                  )
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;

    -- developer juga memakai jalur penyedia (uji)
    EXECUTE format($sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'vendor-profile-edit'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema, v_schema, v_schema);

    EXECUTE format($sql$ DELETE FROM %I.fw_group_has_actions WHERE module_id = 'vendor-edit' $sql$, v_schema);
    EXECUTE format($sql$ DELETE FROM %I.fw_group_has_modules WHERE module_id = 'vendor-edit' $sql$, v_schema);
    EXECUTE format($sql$ DELETE FROM %I.fw_user_has_actions WHERE module_id = 'vendor-edit' $sql$, v_schema);
    EXECUTE format($sql$ DELETE FROM %I.fw_user_has_modules WHERE module_id = 'vendor-edit' $sql$, v_schema);
    EXECUTE format($sql$ DELETE FROM %I.fw_actions WHERE module_id = 'vendor-edit' $sql$, v_schema);
    EXECUTE format($sql$ DELETE FROM %I.fw_modules WHERE module_id = 'vendor-edit' $sql$, v_schema);
END $$;
