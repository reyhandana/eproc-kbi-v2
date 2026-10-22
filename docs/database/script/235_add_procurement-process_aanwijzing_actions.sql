-- =============================================================================
-- 235 — Action aanwijzing_ringkas pada procurement-process
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
-- Prasyarat: 228 (modul), 232 (tahap_buka / tahap_tutup sudah ada)
-- Aksi baru: aanwijzing_ringkas (+ grant developer & tim-pengadaan)
-- Catatan: tahap_buka / tahap_tutup dipakai ulang untuk kode tahap aanwijzing
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/235_add_procurement-process_aanwijzing_actions.sql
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
            ('procurement-process', 'aanwijzing_ringkas', 'aanwijzing', 'ringkas', 'Ringkasan operasional tahap Aanwijzing', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    -- Perbarui deskripsi buka/tutup agar mencakup semua tahap (bukan hanya Pengumuman).
    EXECUTE format($sql$
        UPDATE %I.fw_actions
           SET description = CASE action_id
                 WHEN 'tahap_buka' THEN 'Buka tahap (pending → ongoing)'
                 WHEN 'tahap_tutup' THEN 'Tutup tahap (ongoing → closed)'
                 ELSE description
               END,
               updated_at = NOW()
         WHERE module_id = %L
           AND action_id IN ('tahap_buka', 'tahap_tutup')
    $sql$, v_schema, v_mid);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND a.action_id = 'aanwijzing_ringkas'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;
END $$;
