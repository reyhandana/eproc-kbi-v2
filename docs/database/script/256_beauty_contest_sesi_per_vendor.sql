-- =============================================================================
-- 256 — Beauty Contest per penyedia: banyak sesi aktif per tahap, riwayat, pembatalan, berita acara
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc) — sama dengan search_path koneksi Node.
-- Prasyarat: 155 (beauty_contest_sesi / beauty_contest / beauty_contest_berkas)
-- Perubahan:
--   • beauty_contest_sesi — 1 sesi = 1 penyedia:
--       + vendor_id (FK vendor), sesi_link, sesi_map_url (seperti aanwijzing),
--       + sesi_dimulai_pada / sesi_diselesaikan_pada (waktu aktual), dibatalkan_pada/oleh/alasan,
--       - UNIQUE (paket_tahap_id) dihapus → banyak sesi per tahap,
--       + UNIQUE parsial (paket_tahap_id, vendor_id) untuk status aktif (dijadwalkan|berlangsung):
--         maksimal satu sesi aktif per penyedia; sesi dibatalkan/selesai tetap sebagai riwayat.
--   • beauty_contest (kehadiran + skor penyedia) — dikaitkan 1:1 ke sesi lewat beauty_contest_sesi_id;
--       UNIQUE (paket_tahap_id, vendor_id) dihapus (penyedia boleh punya beberapa sesi berurutan).
--   • beauty_contest_ba — satu berita acara per sesi (nomor, tempat, pembahasan, kesimpulan, cuplikan
--       kehadiran + skor sebagai JSON, rujukan berkas .docx di beauty_contest_berkas).
--
-- Tabel beauty_contest_sesi / beauty_contest masih kosong saat skrip ini dibuat → tanpa migrasi data.
-- Bila ada baris lama tanpa vendor, kolom vendor_id dibiarkan NULL (tidak dipaksa NOT NULL).
--
-- CATATAN KEPEMILIKAN: jalankan dengan role PEMILIK tabel (DDL ALTER/CREATE) agar hak role aplikasi terbawa.
--
-- Idempoten. Eksekusi setelah konfirmasi (target + skrip):
--   bash ./script/run-pg-sql.sh docs/database/script/256_beauty_contest_sesi_per_vendor.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_null_vendor bigint;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── beauty_contest_sesi: kolom baru ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.beauty_contest_sesi
            ADD COLUMN IF NOT EXISTS vendor_id uuid NULL,
            ADD COLUMN IF NOT EXISTS sesi_link varchar(500) NULL,
            ADD COLUMN IF NOT EXISTS sesi_map_url varchar(500) NULL,
            ADD COLUMN IF NOT EXISTS sesi_dimulai_pada timestamptz NULL,
            ADD COLUMN IF NOT EXISTS sesi_diselesaikan_pada timestamptz NULL,
            ADD COLUMN IF NOT EXISTS dibatalkan_pada timestamptz NULL,
            ADD COLUMN IF NOT EXISTS dibatalkan_oleh varchar(50) NULL,
            ADD COLUMN IF NOT EXISTS dibatalkan_alasan text NULL
    $sql$, v_schema);

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
          JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE n.nspname = v_schema AND c.conname = 'fk_beauty_contest_sesi_vendor'
    ) THEN
        EXECUTE format($sql$
            ALTER TABLE %1$I.beauty_contest_sesi
                ADD CONSTRAINT fk_beauty_contest_sesi_vendor FOREIGN KEY (vendor_id)
                REFERENCES %1$I.vendor (vendor_id) ON UPDATE CASCADE ON DELETE RESTRICT
        $sql$, v_schema);
    END IF;

    -- Banyak sesi per tahap: hapus batas satu sesi per tahap.
    EXECUTE format('ALTER TABLE %1$I.beauty_contest_sesi DROP CONSTRAINT IF EXISTS uq_beauty_contest_sesi_tahap', v_schema);

    -- Maksimal satu sesi aktif per penyedia per tahap (riwayat tidak dibatasi).
    EXECUTE format($sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uq_bc_sesi_vendor_aktif
            ON %1$I.beauty_contest_sesi (paket_tahap_id, vendor_id)
            WHERE sesi_status IN ('dijadwalkan', 'berlangsung')
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_bc_sesi_tahap ON %1$I.beauty_contest_sesi (paket_tahap_id)', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_bc_sesi_vendor ON %1$I.beauty_contest_sesi (vendor_id)', v_schema);

    -- vendor_id wajib bila tidak ada baris lama tanpa penyedia.
    EXECUTE format('SELECT COUNT(*) FROM %1$I.beauty_contest_sesi WHERE vendor_id IS NULL', v_schema) INTO v_null_vendor;
    IF v_null_vendor = 0 THEN
        EXECUTE format('ALTER TABLE %1$I.beauty_contest_sesi ALTER COLUMN vendor_id SET NOT NULL', v_schema);
    ELSE
        RAISE NOTICE '256: % sesi lama tanpa penyedia — vendor_id dibiarkan NULL.', v_null_vendor;
    END IF;

    EXECUTE format($sql$
        COMMENT ON COLUMN %1$I.beauty_contest_sesi.vendor_id IS
            'Penyedia peserta sesi ini (1 sesi = 1 penyedia).'
    $sql$, v_schema);

    -- ── beauty_contest: kehadiran + skor per sesi ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.beauty_contest
            ADD COLUMN IF NOT EXISTS beauty_contest_sesi_id uuid NULL
    $sql$, v_schema);

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
          JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE n.nspname = v_schema AND c.conname = 'fk_beauty_contest_sesi'
    ) THEN
        EXECUTE format($sql$
            ALTER TABLE %1$I.beauty_contest
                ADD CONSTRAINT fk_beauty_contest_sesi FOREIGN KEY (beauty_contest_sesi_id)
                REFERENCES %1$I.beauty_contest_sesi (beauty_contest_sesi_id) ON DELETE CASCADE
        $sql$, v_schema);
    END IF;

    EXECUTE format('ALTER TABLE %1$I.beauty_contest DROP CONSTRAINT IF EXISTS uq_beauty_contest_tahap_vendor', v_schema);
    EXECUTE format($sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uq_beauty_contest_sesi
            ON %1$I.beauty_contest (beauty_contest_sesi_id)
            WHERE beauty_contest_sesi_id IS NOT NULL
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_beauty_contest_vendor ON %1$I.beauty_contest (paket_tahap_id, vendor_id)', v_schema);

    -- ── beauty_contest_ba ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.beauty_contest_ba (
            beauty_contest_ba_id     uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                uuid NOT NULL,
            beauty_contest_sesi_id   uuid NOT NULL,
            ba_nomor                 varchar(100) NOT NULL,
            ba_tempat                varchar(500) NULL,
            ba_pembahasan            text NULL,
            ba_kesimpulan            text NULL,
            ba_ringkasan             jsonb NOT NULL DEFAULT '{}'::jsonb,
            beauty_contest_berkas_id uuid NULL,
            created_by               varchar(50) NULL,
            updated_by               varchar(50) NULL,
            created_at               timestamptz NULL DEFAULT now(),
            updated_at               timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_beauty_contest_ba PRIMARY KEY (beauty_contest_ba_id),
            CONSTRAINT uq_beauty_contest_ba_sesi UNIQUE (beauty_contest_sesi_id),
            CONSTRAINT fk_beauty_contest_ba_sesi FOREIGN KEY (beauty_contest_sesi_id)
                REFERENCES %1$I.beauty_contest_sesi (beauty_contest_sesi_id) ON DELETE CASCADE
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        COMMENT ON TABLE %1$I.beauty_contest_ba IS
            'Berita acara beauty contest per sesi (cuplikan kehadiran + skor; berkas .docx di beauty_contest_berkas).'
    $sql$, v_schema);

    RAISE NOTICE '256: beauty contest per penyedia siap (schema %).', v_schema;
END $$;
