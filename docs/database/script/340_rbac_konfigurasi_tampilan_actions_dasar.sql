-- =============================================================================
-- 340 — Pulihkan action dasar konfigurasi-tampilan
--        (data_list, simpan, branding, export/import)
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Grant: developer + eo-sa (bila grup ada)
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/340_rbac_konfigurasi_tampilan_actions_dasar.sql
-- Setelah sukses: login ulang agar izin termuat.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('konfigurasi-tampilan', 'data_list', 'data', 'list', 'Daftar konfigurasi tampilan', 0, NOW(), NOW()),
            ('konfigurasi-tampilan', 'data_save', 'data', 'save', 'Simpan konfigurasi tampilan', 1, NOW(), NOW()),
            ('konfigurasi-tampilan', 'brand_get', 'brand', 'get', 'Baca konfigurasi brand', 0, NOW(), NOW()),
            ('konfigurasi-tampilan', 'brand_save', 'brand', 'save', 'Simpan konfigurasi brand', 1, NOW(), NOW()),
            ('konfigurasi-tampilan', 'brand_upload', 'brand', 'upload', 'Unggah aset branding (logo, favicon, latar login)', 1, NOW(), NOW()),
            ('konfigurasi-tampilan', 'brand_delete', 'brand', 'delete', 'Hapus aset branding (logo, favicon, latar login)', 1, NOW(), NOW()),
            ('konfigurasi-tampilan', 'export_config', 'export', 'config', 'Export konfigurasi tampilan', 0, NOW(), NOW()),
            ('konfigurasi-tampilan', 'import_config', 'import', 'config', 'Import konfigurasi tampilan', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT g.group_id, 'konfigurasi-tampilan', NOW(), NOW()
        FROM (VALUES ('developer'), ('eo-sa')) AS g(group_id)
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups x WHERE x.group_id = g.group_id)
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        JOIN (VALUES ('developer'), ('eo-sa')) AS g(group_id) ON TRUE
        WHERE a.module_id = 'konfigurasi-tampilan'
          AND a.action_id IN (
            'data_list', 'data_save',
            'brand_get', 'brand_save', 'brand_upload', 'brand_delete',
            'export_config', 'import_config'
          )
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups x WHERE x.group_id = g.group_id)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);
END $$;
