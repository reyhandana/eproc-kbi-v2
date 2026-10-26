-- =============================================================================
-- 361 — RBAC unggah/hapus dokumen kontrak katalog
--
-- Prasyarat: 355 (DDL), 358 (wave C modules).
-- Schema: DB_PG_SCHEMA (eproc). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/361_katalog_kontrak_dokumen_actions.sql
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
                'katalog-kontrak-view', 'kontrak_dokumen_upload', 'kontrak', 'dokumen_upload',
                'Unggah lampiran kontrak katalog (pembeli)', 1, NOW(), NOW()
            ),
            (
                'katalog-kontrak-view', 'kontrak_dokumen_delete', 'kontrak', 'dokumen_delete',
                'Hapus lampiran kontrak katalog (pembeli)', 1, NOW(), NOW()
            ),
            (
                'vendor-katalog-kontrak', 'kontrak_dokumen_upload', 'kontrak', 'dokumen_upload',
                'Unggah lampiran kontrak milik penyedia', 1, NOW(), NOW()
            ),
            (
                'vendor-katalog-kontrak', 'kontrak_dokumen_delete', 'kontrak', 'dokumen_delete',
                'Hapus lampiran kontrak milik penyedia', 1, NOW(), NOW()
            )
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    -- developer: semua action baru
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id IN ('katalog-kontrak-view', 'vendor-katalog-kontrak')
          AND a.action_id IN ('kontrak_dokumen_upload', 'kontrak_dokumen_delete')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- pembeli
    FOREACH v_gid IN ARRAY ARRAY['unit-pemohon', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'katalog-kontrak-view'
              AND a.action_id IN ('kontrak_dokumen_upload', 'kontrak_dokumen_delete')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- vendor
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'vendor-katalog-kontrak'
          AND a.action_id IN ('kontrak_dokumen_upload', 'kontrak_dokumen_delete')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);
END $$;
