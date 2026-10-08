-- =============================================================================
-- 164 — Tahap Pengumuman (Detail Paket): pengumuman resmi + lampiran
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 042 (paket_tahap, paket_dokumen), 143 (kolom publik/label paket_dokumen), 162 (aksi stage_*)
-- Perubahan:
--   paket_pengumuman   tabel baru — 1 pengumuman per paket_tahap (nomor, judul, uraian, periode,
--                      kontak, status draf/diterbitkan/ditarik, revisi)
--   paket_dokumen      + kolom paket_pengumuman_id (lampiran milik pengumuman; null = dokumen form paket)
-- RBAC: tidak ada perubahan — stage_pengumuman_{open|submit|close|summary} sudah didaftarkan skrip 162.
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/164_create_paket_pengumuman.sql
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

    -- ── paket_pengumuman ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.paket_pengumuman (
            paket_pengumuman_id        uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  uuid NOT NULL,
            paket_id                   uuid NOT NULL,
            paket_tahap_id             uuid NOT NULL,
            pengumuman_nomor           varchar(60) NULL,
            pengumuman_judul           varchar(500) NULL,
            pengumuman_uraian          text NULL,
            pengumuman_mulai           timestamptz NULL,
            pengumuman_batas_akhir     timestamptz NULL,
            pengumuman_kontak_nama     varchar(150) NULL,
            pengumuman_kontak_email    varchar(150) NULL,
            pengumuman_kontak_telp     varchar(40) NULL,
            pengumuman_status          varchar(20) NOT NULL DEFAULT 'draf',
            pengumuman_revisi          integer NOT NULL DEFAULT 0,
            pengumuman_diterbitkan_pada timestamptz NULL,
            pengumuman_diterbitkan_oleh varchar(50) NULL,
            pengumuman_ditarik_pada    timestamptz NULL,
            pengumuman_ditarik_alasan  text NULL,
            created_by                 varchar(50) NULL,
            updated_by                 varchar(50) NULL,
            created_at                 timestamptz NULL DEFAULT now(),
            updated_at                 timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_paket_pengumuman PRIMARY KEY (paket_pengumuman_id),
            CONSTRAINT uq_paket_pengumuman_tahap UNIQUE (paket_tahap_id),
            CONSTRAINT chk_paket_pengumuman_status CHECK (pengumuman_status IN ('draf', 'diterbitkan', 'ditarik')),
            CONSTRAINT fk_paket_pengumuman_paket FOREIGN KEY (paket_id)
                REFERENCES %1$I.paket (paket_id) ON DELETE CASCADE,
            CONSTRAINT fk_paket_pengumuman_tahap FOREIGN KEY (paket_tahap_id)
                REFERENCES %1$I.paket_tahap (paket_tahap_id) ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_paket_pengumuman_tenant ON %1$I.paket_pengumuman (tenant_id, paket_id)', v_schema);
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS uq_paket_pengumuman_nomor ON %1$I.paket_pengumuman (tenant_id, pengumuman_nomor) WHERE pengumuman_nomor IS NOT NULL', v_schema);

    -- ── paket_dokumen: lampiran milik pengumuman ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.paket_dokumen
            ADD COLUMN IF NOT EXISTS paket_pengumuman_id uuid NULL
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_paket_dokumen_pengumuman ON %1$I.paket_dokumen (paket_pengumuman_id) WHERE paket_pengumuman_id IS NOT NULL', v_schema);

    RAISE NOTICE '164: paket_pengumuman + paket_dokumen.paket_pengumuman_id siap (schema %).', v_schema;
END $$;
