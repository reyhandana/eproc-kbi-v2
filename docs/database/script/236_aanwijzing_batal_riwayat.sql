-- =============================================================================
-- 236 — Aanwijzing: batal + riwayat (banyak baris per tahap)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 045 (tabel aanwijzing), 154 (kolom status), 234 (stage-aanwijzing-edit)
-- Perubahan:
--   • Hapus UNIQUE 1:1 uq_aanwijzing_paket_tahap
--   • Unique parsial: hanya satu aanwijzing aktif (dijadwalkan|berlangsung) per tahap
--   • Kolom batal: dibatalkan_pada, dibatalkan_oleh, dibatalkan_alasan
--   • Action aanwijzing_batal di procurement-process, stage-aanwijzing-edit, aanwijzing
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/236_aanwijzing_batal_riwayat.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Kolom jejak pembatalan.
    EXECUTE format($sql$
        ALTER TABLE %1$I.aanwijzing
            ADD COLUMN IF NOT EXISTS dibatalkan_pada timestamptz NULL,
            ADD COLUMN IF NOT EXISTS dibatalkan_oleh varchar(50) NULL,
            ADD COLUMN IF NOT EXISTS dibatalkan_alasan text NULL
    $sql$, v_schema);

    -- Lepas UNIQUE 1 meeting per tahap → izinkan riwayat (dibatalkan/selesai).
    EXECUTE format($sql$
        ALTER TABLE %1$I.aanwijzing DROP CONSTRAINT IF EXISTS uq_aanwijzing_paket_tahap
    $sql$, v_schema);

    -- Hanya satu aktif (dijadwalkan / berlangsung) per tahap.
    EXECUTE format($sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uq_aanwijzing_tahap_aktif
            ON %1$I.aanwijzing (paket_tahap_id)
            WHERE aanwijzing_status IN ('dijadwalkan', 'berlangsung')
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE INDEX IF NOT EXISTS ix_aanwijzing_tahap_status
            ON %1$I.aanwijzing (paket_tahap_id, aanwijzing_status)
    $sql$, v_schema);

    -- Aksi batal: kertas kerja + form setup + daftar.
    FOREACH v_mid IN ARRAY ARRAY['procurement-process', 'stage-aanwijzing-edit', 'aanwijzing']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            VALUES
                (%2$L, 'aanwijzing_batal', 'aanwijzing', 'batal', 'Batalkan aanwijzing (riwayat tetap tersimpan)', 1, NOW(), NOW())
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
                  AND a.action_id = 'aanwijzing_batal'
                  AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, v_mid);
        END LOOP;
    END LOOP;

    RAISE NOTICE '236: aanwijzing batal + riwayat siap (schema %).', v_schema;
END $$;
