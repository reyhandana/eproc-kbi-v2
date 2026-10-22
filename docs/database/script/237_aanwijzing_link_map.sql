-- =============================================================================
-- 237 — Aanwijzing: tautan meet (online) + URL peta (offline)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 045 (tabel aanwijzing), 154 (kolom metode), 236 (batal/riwayat)
-- Perubahan:
--   • aanwijzing_link     — URL meet (metode online)
--   • aanwijzing_map_url  — URL Google Maps (metode offline)
--   • Grant berkas upload/delete pada stage-aanwijzing-edit (bahan setup)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/237_aanwijzing_link_map.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'stage-aanwijzing-edit';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        ALTER TABLE %1$I.aanwijzing
            ADD COLUMN IF NOT EXISTS aanwijzing_link text NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_map_url text NULL
    $sql$, v_schema);

    -- Bahan setup: unggah/hapus dari modul form.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (%2$L, 'aanwijzing_berkas_upload', 'aanwijzing', 'berkas_upload', 'Unggah bahan / berkas aanwijzing dari setup', 1, NOW(), NOW()),
            (%2$L, 'aanwijzing_berkas_delete', 'aanwijzing', 'berkas_delete', 'Hapus berkas aanwijzing dari setup', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema, v_mid);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND a.action_id IN ('aanwijzing_berkas_upload', 'aanwijzing_berkas_delete')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;

    RAISE NOTICE '237: aanwijzing_link + map_url + grant berkas setup siap (schema %).', v_schema;
END $$;
