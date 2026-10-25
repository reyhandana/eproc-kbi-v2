-- =============================================================================
-- 315 — Dokumen kelengkapan di vendor-profile-edit; cabut vendor-kualifikasi*
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- - Tambah action NIB/izin/akta/pengurus/KBLI pada vendor-profile-edit
-- - Hapus registrasi vendor-kualifikasi, -view, -edit (folder apps/mod sudah dihapus)
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/315_vendor_profile_dokumen_retire_kualifikasi.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_gid text;
    v_mid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Action dokumen / manajerial / KBLI pada form profil penyedia
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-profile-edit', 'vendor_dokumen_insert', 'vendor_dokumen', 'insert', 'Tambah dokumen kelengkapan', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_dokumen_update', 'vendor_dokumen', 'update', 'Ubah dokumen kelengkapan', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_dokumen_delete', 'vendor_dokumen', 'delete', 'Hapus dokumen kelengkapan', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_pengurus_insert', 'vendor_pengurus', 'insert', 'Tambah pengurus', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_pengurus_update', 'vendor_pengurus', 'update', 'Ubah pengurus', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_pengurus_delete', 'vendor_pengurus', 'delete', 'Hapus pengurus', 1, NOW(), NOW()),
            ('vendor-profile-edit', 'vendor_kbli_picklist', 'vendor', 'kbli_picklist', 'Cari KBLI', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'vendor-profile-edit'
              AND a.action_id IN (
                  'vendor_dokumen_insert', 'vendor_dokumen_update', 'vendor_dokumen_delete',
                  'vendor_pengurus_insert', 'vendor_pengurus_update', 'vendor_pengurus_delete',
                  'vendor_kbli_picklist'
              )
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;

    -- Cabut modul kualifikasi terpisah
    FOREACH v_mid IN ARRAY ARRAY['vendor-kualifikasi', 'vendor-kualifikasi-view', 'vendor-kualifikasi-edit']
    LOOP
        EXECUTE format($sql$ DELETE FROM %I.fw_group_has_actions WHERE module_id = %L $sql$, v_schema, v_mid);
        EXECUTE format($sql$ DELETE FROM %I.fw_group_has_modules WHERE module_id = %L $sql$, v_schema, v_mid);
        EXECUTE format($sql$ DELETE FROM %I.fw_user_has_actions WHERE module_id = %L $sql$, v_schema, v_mid);
        EXECUTE format($sql$ DELETE FROM %I.fw_user_has_modules WHERE module_id = %L $sql$, v_schema, v_mid);
        EXECUTE format($sql$ DELETE FROM %I.fw_actions WHERE module_id = %L $sql$, v_schema, v_mid);
        EXECUTE format($sql$ DELETE FROM %I.fw_modules WHERE module_id = %L $sql$, v_schema, v_mid);
    END LOOP;
END $$;
