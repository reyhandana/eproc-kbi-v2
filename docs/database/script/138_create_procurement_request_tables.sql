-- =============================================================================
-- 138 — DDL domain: Procurement Request (ProcReq) — dibentuk Bagian Pengadaan dari RUP / PR
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 034 (vendor), 040/114 (request*), 085 (plan_item), md_* (030)
--
-- Produces: proc_req, proc_req_item, proc_req_item_source, proc_req_tahap,
--           proc_req_persyaratan, proc_req_dokumen, proc_req_tim, proc_req_vendor,
--           proc_req_status_history
--
-- Relasi ProcReq ↔ PR bersifat many-to-many di level item lewat proc_req_item_source
-- (qty_alokasi). Status PR "diproses sebagian/penuh" DIHITUNG dari alokasi aktif
-- (ProcReq berstatus selain ditolak/dibatalkan) — tabel request tidak diubah.
--
-- Idempoten: CREATE IF NOT EXISTS; CHECK/FK ditambah hanya bila belum ada.
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/138_create_procurement_request_tables.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_tbl text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    FOREACH v_tbl IN ARRAY ARRAY['request_lingkup_item', 'plan_item', 'vendor', 'md_metode', 'md_tahap']
    LOOP
        IF to_regclass(format('%I.%I', v_schema, v_tbl)) IS NULL THEN
            RAISE EXCEPTION 'Tabel %.% tidak ditemukan (prasyarat skrip 138).', v_schema, v_tbl;
        END IF;
    END LOOP;

    -- ── proc_req (header) ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.proc_req (
            proc_req_id        UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id          UUID NOT NULL,
            proc_req_nomor     VARCHAR(32) NULL,
            proc_req_judul     VARCHAR(255) NOT NULL,
            proc_req_deskripsi TEXT NULL,
            proc_req_pola      VARCHAR(16) NOT NULL,
            proc_req_status    VARCHAR(32) NOT NULL DEFAULT 'draft',
            organisasi_id      UUID NULL,
            unit_id            VARCHAR(100) NULL,
            tahun_anggaran     INTEGER NULL,
            kategori           VARCHAR(128) NULL,
            metode_id          UUID NULL,
            jenis_pengadaan_id UUID NULL,
            jenis_kontrak      VARCHAR(64) NULL,
            lokasi             TEXT NULL,
            sumber_anggaran    VARCHAR(255) NULL,
            kode_anggaran      VARCHAR(64) NULL,
            pagu               NUMERIC(18,2) NULL,
            hps                NUMERIC(18,2) NOT NULL DEFAULT 0,
            hps_keterangan     TEXT NULL,
            tkdn               NUMERIC(6,2) NULL,
            kbli               VARCHAR(32)[] NULL,
            klasifikasi_usaha  VARCHAR(64)[] NULL,
            tgl_mulai          DATE NULL,
            tgl_selesai        DATE NULL,
            tgl_publish        DATE NULL,
            aanwijzing_batas   TIMESTAMPTZ NULL,
            proc_req_catatan   TEXT NULL,
            created_by         VARCHAR(50) NULL,
            updated_by         VARCHAR(50) NULL,
            approved_by        VARCHAR(50) NULL,
            created_at         TIMESTAMPTZ NULL DEFAULT now(),
            updated_at         TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_proc_req PRIMARY KEY (proc_req_id),
            CONSTRAINT chk_proc_req_pola CHECK (proc_req_pola IN ('rup_langsung', 'konsolidasi', 'pemecahan')),
            CONSTRAINT chk_proc_req_status CHECK (proc_req_status IN
                ('draft', 'pending', 'disetujui', 'ditolak', 'dikembalikan', 'menjadi_paket', 'dibatalkan')),
            CONSTRAINT fk_proc_req_metode FOREIGN KEY (metode_id) REFERENCES %1$I.md_metode (metode_id) ON UPDATE CASCADE ON DELETE SET NULL,
            CONSTRAINT fk_proc_req_created_by FOREIGN KEY (created_by) REFERENCES %1$I.fw_users (user_id) ON UPDATE CASCADE ON DELETE SET NULL,
            CONSTRAINT fk_proc_req_updated_by FOREIGN KEY (updated_by) REFERENCES %1$I.fw_users (user_id) ON UPDATE CASCADE ON DELETE SET NULL,
            CONSTRAINT fk_proc_req_approved_by FOREIGN KEY (approved_by) REFERENCES %1$I.fw_users (user_id) ON UPDATE CASCADE ON DELETE SET NULL
        )
    $sql$, v_schema);
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS uk_proc_req_tenant_nomor ON %I.proc_req (tenant_id, proc_req_nomor) WHERE proc_req_nomor IS NOT NULL', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_proc_req_tenant_status ON %I.proc_req (tenant_id, proc_req_status)', v_schema);

    -- ── proc_req_item ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.proc_req_item (
            proc_req_item_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id        UUID NOT NULL,
            proc_req_id      UUID NOT NULL,
            nama             VARCHAR(255) NOT NULL,
            spesifikasi      TEXT NULL,
            qty              NUMERIC(18,4) NOT NULL DEFAULT 0,
            satuan           VARCHAR(64) NULL,
            harga_satuan     NUMERIC(18,2) NOT NULL DEFAULT 0,
            subtotal         NUMERIC(18,2) NOT NULL DEFAULT 0,
            urutan           INTEGER NOT NULL DEFAULT 1,
            created_by       VARCHAR(50) NULL,
            updated_by       VARCHAR(50) NULL,
            created_at       TIMESTAMPTZ NULL DEFAULT now(),
            updated_at       TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_proc_req_item PRIMARY KEY (proc_req_item_id),
            CONSTRAINT chk_proc_req_item_nilai CHECK (qty >= 0 AND harga_satuan >= 0),
            CONSTRAINT fk_proc_req_item_hdr FOREIGN KEY (proc_req_id) REFERENCES %1$I.proc_req (proc_req_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);

    -- ── proc_req_item_source: alokasi qty item PR / paket RUP ke item ProcReq ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.proc_req_item_source (
            proc_req_item_source_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            proc_req_item_id        UUID NOT NULL,
            request_lingkup_item_id UUID NULL,
            plan_item_id            UUID NULL,
            qty_alokasi             NUMERIC(18,4) NOT NULL,
            nilai_alokasi           NUMERIC(18,2) NOT NULL DEFAULT 0,
            created_by              VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_proc_req_item_source PRIMARY KEY (proc_req_item_source_id),
            CONSTRAINT chk_proc_req_item_source_ref CHECK ((request_lingkup_item_id IS NOT NULL) <> (plan_item_id IS NOT NULL)),
            CONSTRAINT chk_proc_req_item_source_qty CHECK (qty_alokasi > 0),
            CONSTRAINT fk_proc_req_item_source_item FOREIGN KEY (proc_req_item_id) REFERENCES %1$I.proc_req_item (proc_req_item_id) ON UPDATE CASCADE ON DELETE CASCADE,
            CONSTRAINT fk_proc_req_item_source_pr FOREIGN KEY (request_lingkup_item_id) REFERENCES %1$I.request_lingkup_item (request_lingkup_item_id) ON UPDATE CASCADE ON DELETE RESTRICT,
            CONSTRAINT fk_proc_req_item_source_rup FOREIGN KEY (plan_item_id) REFERENCES %1$I.plan_item (plan_item_id) ON UPDATE CASCADE ON DELETE RESTRICT
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_proc_req_item_source_pr ON %I.proc_req_item_source (request_lingkup_item_id) WHERE request_lingkup_item_id IS NOT NULL', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_proc_req_item_source_rup ON %I.proc_req_item_source (plan_item_id) WHERE plan_item_id IS NOT NULL', v_schema);

    -- ── anak ringan: jadwal tahapan, persyaratan, dokumen, tim, vendor, riwayat status ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.proc_req_tahap (
            proc_req_tahap_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id         UUID NOT NULL,
            proc_req_id       UUID NOT NULL,
            tahap_id          UUID NOT NULL,
            urutan            INTEGER NOT NULL,
            mulai             TIMESTAMPTZ NULL,
            selesai           TIMESTAMPTZ NULL,
            keterangan        TEXT NULL,
            wajib             BOOLEAN NOT NULL DEFAULT false,
            created_by        VARCHAR(50) NULL,
            created_at        TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_proc_req_tahap PRIMARY KEY (proc_req_tahap_id),
            CONSTRAINT uk_proc_req_tahap UNIQUE (proc_req_id, tahap_id),
            CONSTRAINT fk_proc_req_tahap_hdr FOREIGN KEY (proc_req_id) REFERENCES %1$I.proc_req (proc_req_id) ON UPDATE CASCADE ON DELETE CASCADE,
            CONSTRAINT fk_proc_req_tahap_tahap FOREIGN KEY (tahap_id) REFERENCES %1$I.md_tahap (tahap_id) ON UPDATE CASCADE ON DELETE RESTRICT
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.proc_req_persyaratan (
            proc_req_persyaratan_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            proc_req_id             UUID NOT NULL,
            nama                    VARCHAR(255) NOT NULL,
            wajib                   BOOLEAN NOT NULL DEFAULT false,
            dipilih                 BOOLEAN NOT NULL DEFAULT true,
            keterangan              TEXT NULL,
            urutan                  INTEGER NOT NULL DEFAULT 1,
            created_by              VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_proc_req_persyaratan PRIMARY KEY (proc_req_persyaratan_id),
            CONSTRAINT fk_proc_req_persyaratan_hdr FOREIGN KEY (proc_req_id) REFERENCES %1$I.proc_req (proc_req_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.proc_req_dokumen (
            proc_req_dokumen_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id           UUID NOT NULL,
            proc_req_id         UUID NOT NULL,
            jenis               VARCHAR(128) NOT NULL,
            nomor               VARCHAR(128) NULL,
            nama                VARCHAR(255) NULL,
            tanggal             DATE NULL,
            url                 TEXT NULL,
            publik              BOOLEAN NOT NULL DEFAULT false,
            created_by          VARCHAR(50) NULL,
            created_at          TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_proc_req_dokumen PRIMARY KEY (proc_req_dokumen_id),
            CONSTRAINT fk_proc_req_dokumen_hdr FOREIGN KEY (proc_req_id) REFERENCES %1$I.proc_req (proc_req_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.proc_req_tim (
            proc_req_tim_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id       UUID NOT NULL,
            proc_req_id     UUID NOT NULL,
            user_id         VARCHAR(50) NOT NULL,
            peran           VARCHAR(16) NOT NULL,
            created_by      VARCHAR(50) NULL,
            created_at      TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_proc_req_tim PRIMARY KEY (proc_req_tim_id),
            CONSTRAINT chk_proc_req_tim_peran CHECK (peran IN ('user', 'pengadaan')),
            CONSTRAINT uk_proc_req_tim UNIQUE (proc_req_id, user_id, peran),
            CONSTRAINT fk_proc_req_tim_hdr FOREIGN KEY (proc_req_id) REFERENCES %1$I.proc_req (proc_req_id) ON UPDATE CASCADE ON DELETE CASCADE,
            CONSTRAINT fk_proc_req_tim_user FOREIGN KEY (user_id) REFERENCES %1$I.fw_users (user_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.proc_req_vendor (
            proc_req_vendor_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id          UUID NOT NULL,
            proc_req_id        UUID NOT NULL,
            vendor_id          UUID NOT NULL,
            created_by         VARCHAR(50) NULL,
            created_at         TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_proc_req_vendor PRIMARY KEY (proc_req_vendor_id),
            CONSTRAINT uk_proc_req_vendor UNIQUE (proc_req_id, vendor_id),
            CONSTRAINT fk_proc_req_vendor_hdr FOREIGN KEY (proc_req_id) REFERENCES %1$I.proc_req (proc_req_id) ON UPDATE CASCADE ON DELETE CASCADE,
            CONSTRAINT fk_proc_req_vendor_vendor FOREIGN KEY (vendor_id) REFERENCES %1$I.vendor (vendor_id) ON UPDATE CASCADE ON DELETE RESTRICT
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.proc_req_status_history (
            proc_req_status_history_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            proc_req_id                UUID NOT NULL,
            status_dari                VARCHAR(32) NULL,
            status_ke                  VARCHAR(32) NOT NULL,
            user_id                    VARCHAR(50) NULL,
            catatan                    TEXT NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_proc_req_status_history PRIMARY KEY (proc_req_status_history_id),
            CONSTRAINT fk_proc_req_status_history_hdr FOREIGN KEY (proc_req_id) REFERENCES %1$I.proc_req (proc_req_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);

    FOREACH v_tbl IN ARRAY ARRAY['proc_req_item', 'proc_req_tahap', 'proc_req_persyaratan', 'proc_req_dokumen', 'proc_req_tim', 'proc_req_vendor', 'proc_req_status_history']
    LOOP
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%2$s_hdr ON %1$I.%2$I (tenant_id, proc_req_id)', v_schema, v_tbl);
    END LOOP;

    RAISE NOTICE '138: tabel procurement request siap (schema %).', v_schema;
END $$;
