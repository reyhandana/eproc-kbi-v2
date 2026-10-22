-- =============================================================================
-- 232 — Aksi ringkas/buka/tutup tahap Pengumuman di procurement-process
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 228 (modul procurement-process)
-- Aksi baru: pengumuman_ringkas, tahap_buka, tahap_tutup (+ grant developer & tim-pengadaan)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/232_add_procurement-process_pengumuman_actions.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'procurement-process';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('procurement-process', 'pengumuman_ringkas', 'pengumuman', 'ringkas', 'Ringkasan operasional tahap Pengumuman', 0, NOW(), NOW()),
            ('procurement-process', 'tahap_buka', 'tahap', 'buka', 'Buka tahap Pengumuman', 1, NOW(), NOW()),
            ('procurement-process', 'tahap_tutup', 'tahap', 'tutup', 'Tutup tahap Pengumuman', 1, NOW(), NOW())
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
              AND a.action_id IN ('pengumuman_ringkas', 'tahap_buka', 'tahap_tutup')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;
END $$;
