-- =============================================================================
-- 174 — Kualifikasi (prakualifikasi + pascakualifikasi): pengaturan, peserta, nilai per kriteria, dokumen
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: paket_tahap, vendor, md_kriteria_evaluasi, md_tahap (tahap prakualifikasi/pascakualifikasi sudah ada)
-- Perubahan (satu mesin dipakai dua tahap; dibedakan lewat paket_tahap → md_tahap.tahap_kode):
--   kualifikasi            tabel baru — 1 pengaturan per paket_tahap (nomor, ambang lulus, jadwal, status)
--   kualifikasi_peserta    tabel baru — skor + keputusan (menunggu/lolos/gugur) per penyedia
--   kualifikasi_nilai      tabel baru — nilai per kriteria (snapshot nama + bobot dari md_kriteria_evaluasi)
--   kualifikasi_dokumen    tabel baru — dokumen kualifikasi yang diunggah penyedia
-- Ambang lulus bawaan: tenant_config.tenant_config_json -> passing_grade_prakualifikasi / passing_grade_pascakualifikasi
--   (bila tidak ada, 70); dapat diubah per paket-tahap di kualifikasi.kualifikasi_passing_grade.
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/174_create_kualifikasi.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.paket_tahap', v_schema)) IS NULL OR to_regclass(format('%I.vendor', v_schema)) IS NULL
       OR to_regclass(format('%I.md_kriteria_evaluasi', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel prasyarat (paket_tahap, vendor, md_kriteria_evaluasi) tidak lengkap di schema %.', v_schema;
    END IF;

    -- ── kualifikasi ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.kualifikasi (
            kualifikasi_id            uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                 uuid NOT NULL,
            paket_tahap_id            uuid NOT NULL,
            kualifikasi_nomor         varchar(60) NULL,
            kualifikasi_passing_grade numeric(5,2) NOT NULL DEFAULT 70,
            kualifikasi_mulai         timestamptz NULL,
            kualifikasi_selesai       timestamptz NULL,
            kualifikasi_catatan       text NULL,
            kualifikasi_status        varchar(20) NOT NULL DEFAULT 'draft',
            created_by                varchar(50) NULL,
            updated_by                varchar(50) NULL,
            approved_by               varchar(50) NULL,
            created_at                timestamptz NULL DEFAULT now(),
            updated_at                timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_kualifikasi PRIMARY KEY (kualifikasi_id),
            CONSTRAINT uq_kualifikasi_tahap UNIQUE (paket_tahap_id),
            CONSTRAINT chk_kualifikasi_status CHECK (kualifikasi_status IN ('draft', 'berjalan', 'selesai')),
            CONSTRAINT chk_kualifikasi_grade CHECK (kualifikasi_passing_grade >= 0 AND kualifikasi_passing_grade <= 100),
            CONSTRAINT fk_kualifikasi_tahap FOREIGN KEY (paket_tahap_id)
                REFERENCES %1$I.paket_tahap (paket_tahap_id) ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_kualifikasi_tenant ON %1$I.kualifikasi (tenant_id)', v_schema);

    -- ── kualifikasi_peserta ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.kualifikasi_peserta (
            kualifikasi_peserta_id            uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                         uuid NOT NULL,
            kualifikasi_id                    uuid NOT NULL,
            vendor_id                         uuid NOT NULL,
            kualifikasi_peserta_skor          numeric(6,2) NULL,
            kualifikasi_peserta_hasil         varchar(20) NOT NULL DEFAULT 'menunggu',
            kualifikasi_peserta_alasan        text NULL,
            kualifikasi_peserta_catatan       text NULL,
            kualifikasi_peserta_dinilai_oleh  varchar(50) NULL,
            kualifikasi_peserta_dinilai_pada  timestamptz NULL,
            kualifikasi_peserta_diputuskan_oleh varchar(50) NULL,
            kualifikasi_peserta_diputuskan_pada timestamptz NULL,
            created_by                        varchar(50) NULL,
            updated_by                        varchar(50) NULL,
            approved_by                       varchar(50) NULL,
            created_at                        timestamptz NULL DEFAULT now(),
            updated_at                        timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_kualifikasi_peserta PRIMARY KEY (kualifikasi_peserta_id),
            CONSTRAINT uq_kualifikasi_peserta UNIQUE (kualifikasi_id, vendor_id),
            CONSTRAINT chk_kualifikasi_peserta_hasil CHECK (kualifikasi_peserta_hasil IN ('menunggu', 'lolos', 'gugur')),
            CONSTRAINT chk_kualifikasi_peserta_skor CHECK (kualifikasi_peserta_skor IS NULL OR (kualifikasi_peserta_skor >= 0 AND kualifikasi_peserta_skor <= 100)),
            CONSTRAINT fk_kualifikasi_peserta_kual FOREIGN KEY (kualifikasi_id)
                REFERENCES %1$I.kualifikasi (kualifikasi_id) ON DELETE CASCADE,
            CONSTRAINT fk_kualifikasi_peserta_vendor FOREIGN KEY (vendor_id)
                REFERENCES %1$I.vendor (vendor_id) ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_kualifikasi_peserta_tenant ON %1$I.kualifikasi_peserta (tenant_id)', v_schema);

    -- ── kualifikasi_nilai ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.kualifikasi_nilai (
            kualifikasi_nilai_id            uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                       uuid NOT NULL,
            kualifikasi_peserta_id          uuid NOT NULL,
            kriteria_evaluasi_id            uuid NULL,
            kualifikasi_nilai_kriteria_nama varchar(255) NOT NULL,
            kualifikasi_nilai_kriteria_bobot numeric NULL,
            kualifikasi_nilai_angka         numeric(6,2) NOT NULL,
            kualifikasi_nilai_catatan       text NULL,
            created_by                      varchar(50) NULL,
            updated_by                      varchar(50) NULL,
            created_at                      timestamptz NULL DEFAULT now(),
            updated_at                      timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_kualifikasi_nilai PRIMARY KEY (kualifikasi_nilai_id),
            CONSTRAINT uq_kualifikasi_nilai UNIQUE (kualifikasi_peserta_id, kriteria_evaluasi_id),
            CONSTRAINT chk_kualifikasi_nilai_angka CHECK (kualifikasi_nilai_angka >= 0 AND kualifikasi_nilai_angka <= 100),
            CONSTRAINT fk_kualifikasi_nilai_peserta FOREIGN KEY (kualifikasi_peserta_id)
                REFERENCES %1$I.kualifikasi_peserta (kualifikasi_peserta_id) ON DELETE CASCADE,
            CONSTRAINT fk_kualifikasi_nilai_kriteria FOREIGN KEY (kriteria_evaluasi_id)
                REFERENCES %1$I.md_kriteria_evaluasi (kriteria_evaluasi_id) ON DELETE SET NULL
        )
    $sql$, v_schema);

    -- ── kualifikasi_dokumen ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.kualifikasi_dokumen (
            kualifikasi_dokumen_id    uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                 uuid NOT NULL,
            kualifikasi_id            uuid NOT NULL,
            vendor_id                 uuid NOT NULL,
            kualifikasi_dokumen_jenis varchar(100) NULL,
            kualifikasi_dokumen_nama  varchar(255) NOT NULL,
            kualifikasi_dokumen_url   text NOT NULL,
            created_by                varchar(50) NULL,
            updated_by                varchar(50) NULL,
            created_at                timestamptz NULL DEFAULT now(),
            updated_at                timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_kualifikasi_dokumen PRIMARY KEY (kualifikasi_dokumen_id),
            CONSTRAINT fk_kualifikasi_dokumen_kual FOREIGN KEY (kualifikasi_id)
                REFERENCES %1$I.kualifikasi (kualifikasi_id) ON DELETE CASCADE,
            CONSTRAINT fk_kualifikasi_dokumen_vendor FOREIGN KEY (vendor_id)
                REFERENCES %1$I.vendor (vendor_id) ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_kualifikasi_dokumen_kual_vendor ON %1$I.kualifikasi_dokumen (kualifikasi_id, vendor_id)', v_schema);

    RAISE NOTICE '174: tabel kualifikasi, kualifikasi_peserta, kualifikasi_nilai, kualifikasi_dokumen siap (schema %).', v_schema;
END $$;
