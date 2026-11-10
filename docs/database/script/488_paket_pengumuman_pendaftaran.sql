-- =============================================================================
-- 488 — Saklar publikasi paket + periode pendaftaran pengumuman
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 164 (paket_pengumuman), 228 (modul procurement-process)
-- Perubahan:
--   paket.pakai_publikasi
--   paket_pengumuman.pendaftaran_mulai / pendaftaran_batas_akhir
--   aksi procurement-process.pengumuman_pendaftar_dokumen
-- Tender yang sudah ada diisi pakai_publikasi = true.
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/488_paket_pengumuman_pendaftaran.sql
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

    IF to_regclass(format('%I.paket', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.paket_pengumuman', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket_pengumuman tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        'ALTER TABLE %I.paket ADD COLUMN IF NOT EXISTS pakai_publikasi boolean NOT NULL DEFAULT false',
        v_schema
    );
    EXECUTE format(
        'COMMENT ON COLUMN %I.paket.pakai_publikasi IS %L',
        v_schema,
        'Saklar publikasi pengumuman. Tender selalu true. Metode lain default false.'
    );

    EXECUTE format($sql$
        UPDATE %1$I.paket p
        SET pakai_publikasi = true
        FROM %1$I.md_metode m
        WHERE p.metode_id = m.metode_id
          AND m.metode_kode = 'tender'
          AND p.pakai_publikasi = false
    $sql$, v_schema);

    EXECUTE format(
        'ALTER TABLE %I.paket_pengumuman ADD COLUMN IF NOT EXISTS pendaftaran_mulai timestamptz NULL',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.paket_pengumuman ADD COLUMN IF NOT EXISTS pendaftaran_batas_akhir timestamptz NULL',
        v_schema
    );
    EXECUTE format(
        'COMMENT ON COLUMN %I.paket_pengumuman.pendaftaran_mulai IS %L',
        v_schema,
        'Awal periode pendaftaran penyedia pada tahap pengumuman.'
    );
    EXECUTE format(
        'COMMENT ON COLUMN %I.paket_pengumuman.pendaftaran_batas_akhir IS %L',
        v_schema,
        'Akhir periode pendaftaran penyedia pada tahap pengumuman.'
    );

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (%L, 'pengumuman_pendaftar_dokumen', 'pengumuman', 'pendaftar_dokumen', 'Dokumen pendaftaran penyedia pada tahap pengumuman', 0, NOW(), NOW())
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
              AND a.action_id = 'pengumuman_pendaftar_dokumen'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;

    RAISE NOTICE '488: pakai_publikasi, periode pendaftaran, dan aksi dokumen pendaftar siap di schema %.', v_schema;
END $$;
