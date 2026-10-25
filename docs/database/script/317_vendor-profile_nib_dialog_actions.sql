-- =============================================================================
-- 317 — Action dialog NIB pada vendor-profile
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Tambah aksi simpan NIB / KBLI / unggah berkas di modul profil (dialog, bukan modul baru).
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/317_vendor-profile_nib_dialog_actions.sql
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
            ('vendor-profile', 'vendor_update', 'vendor', 'update', 'Simpan KBLI / data terkait NIB', 1, NOW(), NOW()),
            ('vendor-profile', 'vendor_dokumen_insert', 'vendor_dokumen', 'insert', 'Tambah NIB', 1, NOW(), NOW()),
            ('vendor-profile', 'vendor_dokumen_update', 'vendor_dokumen', 'update', 'Ubah NIB', 1, NOW(), NOW()),
            ('vendor-profile', 'vendor_file_upload', 'vendor', 'file_upload', 'Unggah berkas NIB', 1, NOW(), NOW()),
            ('vendor-profile', 'vendor_kbli_picklist', 'vendor', 'kbli_picklist', 'Cari KBLI', 0, NOW(), NOW())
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
            WHERE a.module_id = 'vendor-profile'
              AND a.action_id IN (
                  'vendor_update', 'vendor_dokumen_insert', 'vendor_dokumen_update',
                  'vendor_file_upload', 'vendor_kbli_picklist'
              )
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;
END $$;
