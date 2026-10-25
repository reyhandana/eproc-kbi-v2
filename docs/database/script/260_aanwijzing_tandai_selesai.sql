-- =============================================================================
-- 260 — Aanwijzing: tandai sesi selesai (tatap muka/daring) sebelum berita acara
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc) — sama dengan search_path koneksi Node.
-- Prasyarat: 235 / 247 (procurement-process aanwijzing + jejak sesi), 238 (stage-aanwijzing-process)
-- Perubahan:
--   • Action procurement-process: aanwijzing_tandai_selesai
--   • Action stage-aanwijzing-process: sesi_tandai_selesai
--   • Hak: developer + tim-pengadaan
-- Aturan (di kode): hanya metode offline/online, jadwal sudah mulai, sesi belum ditandai.
--   E-Aanwijzing diselesaikan lewat Tutup Sesi di ruang. Setelah ditandai, berita acara dapat dibuat.
--
-- Idempoten. Eksekusi setelah konfirmasi (target + skrip):
--   bash ./script/run-pg-sql.sh docs/database/script/260_aanwijzing_tandai_selesai.sql
-- Setelah sukses: restart API / login ulang bila RBAC belum terbaca.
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
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('procurement-process', 'aanwijzing_tandai_selesai', 'aanwijzing', 'tandai_selesai',
             'Tandai sesi aanwijzing tatap muka/daring selesai', 1, NOW(), NOW()),
            ('stage-aanwijzing-process', 'sesi_tandai_selesai', 'sesi', 'tandai_selesai',
             'Tandai sesi aanwijzing tatap muka/daring selesai', 1, NOW(), NOW())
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
            WHERE a.action_id IN ('aanwijzing_tandai_selesai', 'sesi_tandai_selesai')
              AND a.module_id IN ('procurement-process', 'stage-aanwijzing-process')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '260: tandai selesai aanwijzing siap (schema %).', v_schema;
END $$;
