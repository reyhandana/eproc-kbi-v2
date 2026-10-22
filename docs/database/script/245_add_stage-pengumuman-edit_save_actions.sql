-- =============================================================================
-- 245 — Aksi simpan / terbit / tarik / lampiran di stage-pengumuman-edit
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 231 (modul stage-pengumuman-edit), tabel paket_pengumuman + paket_dokumen
-- Aksi baru: pengumuman_save, pengumuman_terbit, pengumuman_tarik,
--            pengumuman_lampiran_upload, pengumuman_lampiran_delete
-- Grant: developer + tim-pengadaan
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/245_add_stage-pengumuman-edit_save_actions.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'stage-pengumuman-edit';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('stage-pengumuman-edit', 'pengumuman_save', 'pengumuman', 'save', 'Simpan draf pengumuman tahap', 1, NOW(), NOW()),
            ('stage-pengumuman-edit', 'pengumuman_terbit', 'pengumuman', 'terbit', 'Terbitkan pengumuman tahap', 1, NOW(), NOW()),
            ('stage-pengumuman-edit', 'pengumuman_tarik', 'pengumuman', 'tarik', 'Tarik pengumuman yang tayang', 1, NOW(), NOW()),
            ('stage-pengumuman-edit', 'pengumuman_lampiran_upload', 'pengumuman', 'lampiran_upload', 'Unggah lampiran pengumuman', 1, NOW(), NOW()),
            ('stage-pengumuman-edit', 'pengumuman_lampiran_delete', 'pengumuman', 'lampiran_delete', 'Hapus lampiran pengumuman', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;
END $$;
