-- =============================================================================
-- 360 — RBAC unggah/hapus dokumen item katalog (vendor-katalog-edit)
--
-- Prasyarat: 355 (DDL), 356 (wave A modules).
-- Schema: DB_PG_SCHEMA (eproc). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/360_katalog_item_dokumen_actions.sql
-- Setelah sukses: login ulang (RBAC).
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (
                'vendor-katalog-edit', 'item_dokumen_upload', 'item', 'dokumen_upload',
                'Unggah lampiran/gambar item katalog', 1, NOW(), NOW()
            ),
            (
                'vendor-katalog-edit', 'item_dokumen_delete', 'item', 'dokumen_delete',
                'Hapus lampiran item katalog', 1, NOW(), NOW()
            )
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'vendor-katalog-edit'
              AND a.action_id IN ('item_dokumen_upload', 'item_dokumen_delete')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;
END $$;
