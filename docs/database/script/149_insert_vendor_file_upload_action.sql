-- =============================================================================
-- 149 — Aksi unggah berkas penyedia (form entry vendor-edit)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 136/137 (modul vendor-edit + aksi dokumen)
-- Aksi baru vendor-edit.vendor_file_upload (logo, KOP, dokumen legalitas, lampiran); diberikan ke semua grup yang
-- sudah memiliki vendor_dokumen_insert di vendor-edit, ditambah developer.
-- Idempoten: ON CONFLICT. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/149_insert_vendor_file_upload_action.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES ('vendor-edit', 'vendor_file_upload', 'vendor', 'file_upload', 'Unggah berkas penyedia (logo, KOP, dokumen)', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT DISTINCT g.group_id, 'vendor-edit', 'vendor_file_upload', NOW(), NOW()
        FROM %1$I.fw_group_has_actions g
        WHERE g.module_id = 'vendor-edit' AND g.action_id = 'vendor_dokumen_insert'
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', 'vendor-edit', 'vendor_file_upload', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '149: aksi vendor_file_upload terdaftar (schema %).', v_schema;
END $$;
