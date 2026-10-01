-- =============================================================================
-- 143 — Paket Pengadaan dari Procurement Request: kolom baru paket + tabel anak
--        (paket_proc_req, paket_item, paket_persyaratan, paket_tim, paket_vendor,
--         paket_status_history) + kode paket data lama
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 042/115 (paket*), 138 (proc_req*)
-- Semua perubahan ADITIF — modul hilir (tender, bidding, evaluasi, penetapan, kontrak,
-- laporan, dashboard) yang membaca paket/paket_tahap/paket_detail tidak terpengaruh.
--
-- Satu ProcReq hanya boleh berada di satu paket AKTIF: paket_proc_req.aktif + unique parsial
-- (proc_req_id) WHERE aktif; aktif=false saat paket dibatalkan / tender ulang.
--
-- Idempoten: IF NOT EXISTS; kode paket hanya diisi untuk baris yang masih kosong.
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/143_alter_paket_proc_req.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_tbl text;
    v_filled int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    FOREACH v_tbl IN ARRAY ARRAY['paket', 'paket_tahap', 'paket_dokumen', 'proc_req']
    LOOP
        IF to_regclass(format('%I.%I', v_schema, v_tbl)) IS NULL THEN
            RAISE EXCEPTION 'Tabel %.% tidak ditemukan (prasyarat skrip 143).', v_schema, v_tbl;
        END IF;
    END LOOP;

    -- ── paket: kolom identitas/klasifikasi/anggaran + lineage tender ulang ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.paket
            ADD COLUMN IF NOT EXISTS paket_kode VARCHAR(32) NULL,
            ADD COLUMN IF NOT EXISTS paket_deskripsi TEXT NULL,
            ADD COLUMN IF NOT EXISTS organisasi_id UUID NULL,
            ADD COLUMN IF NOT EXISTS unit_id VARCHAR(100) NULL,
            ADD COLUMN IF NOT EXISTS tahun_anggaran INTEGER NULL,
            ADD COLUMN IF NOT EXISTS jenis_pengadaan_id UUID NULL,
            ADD COLUMN IF NOT EXISTS kategori VARCHAR(128) NULL,
            ADD COLUMN IF NOT EXISTS jenis_kontrak VARCHAR(64) NULL,
            ADD COLUMN IF NOT EXISTS lokasi TEXT NULL,
            ADD COLUMN IF NOT EXISTS sumber_anggaran VARCHAR(255) NULL,
            ADD COLUMN IF NOT EXISTS kode_anggaran VARCHAR(64) NULL,
            ADD COLUMN IF NOT EXISTS paket_pagu NUMERIC(18,2) NULL,
            ADD COLUMN IF NOT EXISTS paket_parent_id UUID NULL,
            ADD COLUMN IF NOT EXISTS paket_tender_ke INTEGER NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS paket_alasan_batal TEXT NULL
    $sql$, v_schema);
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_paket_parent' AND conrelid = format('%I.paket', v_schema)::regclass
    ) THEN
        EXECUTE format($sql$ ALTER TABLE %1$I.paket ADD CONSTRAINT fk_paket_parent
            FOREIGN KEY (paket_parent_id) REFERENCES %1$I.paket (paket_id) ON UPDATE CASCADE ON DELETE SET NULL $sql$, v_schema);
    END IF;
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS uk_paket_tenant_kode ON %I.paket (tenant_id, paket_kode) WHERE paket_kode IS NOT NULL', v_schema);

    -- ── paket_tahap: jadwal rencana + keterangan + flag wajib (snapshot dari ProcReq) ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.paket_tahap
            ADD COLUMN IF NOT EXISTS paket_tahap_mulai TIMESTAMPTZ NULL,
            ADD COLUMN IF NOT EXISTS paket_tahap_selesai TIMESTAMPTZ NULL,
            ADD COLUMN IF NOT EXISTS paket_tahap_keterangan TEXT NULL,
            ADD COLUMN IF NOT EXISTS paket_tahap_wajib BOOLEAN NULL
    $sql$, v_schema);

    -- ── paket_dokumen: metadata dokumen ProcReq + jenis bebas ('lainnya') ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.paket_dokumen
            ADD COLUMN IF NOT EXISTS paket_dokumen_nomor VARCHAR(128) NULL,
            ADD COLUMN IF NOT EXISTS paket_dokumen_tanggal DATE NULL,
            ADD COLUMN IF NOT EXISTS paket_dokumen_publik BOOLEAN NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS paket_dokumen_label VARCHAR(128) NULL
    $sql$, v_schema);
    EXECUTE format('ALTER TABLE %I.paket_dokumen ALTER COLUMN paket_dokumen_url DROP NOT NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.paket_dokumen DROP CONSTRAINT IF EXISTS chk_paket_dokumen_jenis', v_schema);
    EXECUTE format($sql$ ALTER TABLE %I.paket_dokumen ADD CONSTRAINT chk_paket_dokumen_jenis CHECK (paket_dokumen_jenis IN
        ('tor_kak', 'hps', 'undangan', 'berita_acara', 'hasil_evaluasi', 'dokumen_penetapan', 'lainnya')) $sql$, v_schema);

    -- ── paket_proc_req: ProcReq pembentuk paket (satu ProcReq di satu paket aktif) ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.paket_proc_req (
            paket_proc_req_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id         UUID NOT NULL,
            paket_id          UUID NOT NULL,
            proc_req_id       UUID NOT NULL,
            aktif             BOOLEAN NOT NULL DEFAULT true,
            created_by        VARCHAR(50) NULL,
            created_at        TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_paket_proc_req PRIMARY KEY (paket_proc_req_id),
            CONSTRAINT uq_paket_proc_req UNIQUE (paket_id, proc_req_id),
            CONSTRAINT fk_paket_proc_req_paket FOREIGN KEY (paket_id) REFERENCES %1$I.paket (paket_id) ON UPDATE CASCADE ON DELETE CASCADE,
            CONSTRAINT fk_paket_proc_req_proc_req FOREIGN KEY (proc_req_id) REFERENCES %1$I.proc_req (proc_req_id) ON UPDATE CASCADE ON DELETE RESTRICT
        )
    $sql$, v_schema);
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS uk_paket_proc_req_aktif ON %I.paket_proc_req (proc_req_id) WHERE aktif', v_schema);

    -- ── anak ringan: item (snapshot), persyaratan, tim, vendor diundang, riwayat status ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.paket_item (
            paket_item_id    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id        UUID NOT NULL,
            paket_id         UUID NOT NULL,
            proc_req_item_id UUID NULL,
            nama             VARCHAR(255) NOT NULL,
            spesifikasi      TEXT NULL,
            qty              NUMERIC(18,4) NOT NULL DEFAULT 0,
            satuan           VARCHAR(64) NULL,
            harga_satuan     NUMERIC(18,2) NOT NULL DEFAULT 0,
            subtotal         NUMERIC(18,2) NOT NULL DEFAULT 0,
            urutan           INTEGER NOT NULL DEFAULT 1,
            created_by       VARCHAR(50) NULL,
            created_at       TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_paket_item PRIMARY KEY (paket_item_id),
            CONSTRAINT fk_paket_item_paket FOREIGN KEY (paket_id) REFERENCES %1$I.paket (paket_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.paket_persyaratan (
            paket_persyaratan_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            paket_id             UUID NOT NULL,
            nama                 VARCHAR(255) NOT NULL,
            wajib                BOOLEAN NOT NULL DEFAULT false,
            dipilih              BOOLEAN NOT NULL DEFAULT true,
            keterangan           TEXT NULL,
            urutan               INTEGER NOT NULL DEFAULT 1,
            created_by           VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_paket_persyaratan PRIMARY KEY (paket_persyaratan_id),
            CONSTRAINT fk_paket_persyaratan_paket FOREIGN KEY (paket_id) REFERENCES %1$I.paket (paket_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.paket_tim (
            paket_tim_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id    UUID NOT NULL,
            paket_id     UUID NOT NULL,
            user_id      VARCHAR(50) NOT NULL,
            peran        VARCHAR(16) NOT NULL,
            created_by   VARCHAR(50) NULL,
            created_at   TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_paket_tim PRIMARY KEY (paket_tim_id),
            CONSTRAINT chk_paket_tim_peran CHECK (peran IN ('user', 'pengadaan')),
            CONSTRAINT uq_paket_tim UNIQUE (paket_id, user_id, peran),
            CONSTRAINT fk_paket_tim_paket FOREIGN KEY (paket_id) REFERENCES %1$I.paket (paket_id) ON UPDATE CASCADE ON DELETE CASCADE,
            CONSTRAINT fk_paket_tim_user FOREIGN KEY (user_id) REFERENCES %1$I.fw_users (user_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.paket_vendor (
            paket_vendor_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id       UUID NOT NULL,
            paket_id        UUID NOT NULL,
            vendor_id       UUID NOT NULL,
            created_by      VARCHAR(50) NULL,
            created_at      TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_paket_vendor PRIMARY KEY (paket_vendor_id),
            CONSTRAINT uq_paket_vendor UNIQUE (paket_id, vendor_id),
            CONSTRAINT fk_paket_vendor_paket FOREIGN KEY (paket_id) REFERENCES %1$I.paket (paket_id) ON UPDATE CASCADE ON DELETE CASCADE,
            CONSTRAINT fk_paket_vendor_vendor FOREIGN KEY (vendor_id) REFERENCES %1$I.vendor (vendor_id) ON UPDATE CASCADE ON DELETE RESTRICT
        )
    $sql$, v_schema);
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.paket_status_history (
            paket_status_history_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            paket_id                UUID NOT NULL,
            status_dari             VARCHAR(32) NULL,
            status_ke               VARCHAR(32) NOT NULL,
            user_id                 VARCHAR(50) NULL,
            catatan                 TEXT NULL,
            created_at              TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_paket_status_history PRIMARY KEY (paket_status_history_id),
            CONSTRAINT fk_paket_status_history_paket FOREIGN KEY (paket_id) REFERENCES %1$I.paket (paket_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);
    FOREACH v_tbl IN ARRAY ARRAY['paket_proc_req', 'paket_item', 'paket_persyaratan', 'paket_tim', 'paket_vendor', 'paket_status_history']
    LOOP
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%2$s_paket ON %1$I.%2$I (tenant_id, paket_id)', v_schema, v_tbl);
    END LOOP;

    -- ── kode paket data lama: PKT-{tahun}-{urut 4} per tenant+tahun menurut created_at ──
    EXECUTE format(
        $sql$
        WITH src AS (
            SELECT paket_id, tenant_id, paket_kode, created_at,
                   EXTRACT(YEAR FROM COALESCE(created_at, now()))::int AS tahun
            FROM %1$I.paket
        ),
        base AS (
            SELECT tenant_id, tahun,
                   COALESCE(MAX(NULLIF(substring(paket_kode FROM '(\d+)$'), '')::int)
                            FILTER (WHERE paket_kode LIKE 'PKT-' || tahun || '-%%'), 0) AS max_urut
            FROM src GROUP BY tenant_id, tahun
        ),
        todo AS (
            SELECT paket_id, tenant_id, tahun,
                   row_number() OVER (PARTITION BY tenant_id, tahun ORDER BY created_at, paket_id) AS rn
            FROM src WHERE paket_kode IS NULL
        )
        UPDATE %1$I.paket p
        SET paket_kode = 'PKT-' || t.tahun || '-' || lpad((b.max_urut + t.rn)::text, 4, '0'),
            tahun_anggaran = COALESCE(p.tahun_anggaran, t.tahun)
        FROM todo t JOIN base b ON b.tenant_id = t.tenant_id AND b.tahun = t.tahun
        WHERE p.paket_id = t.paket_id
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_filled = ROW_COUNT;

    RAISE NOTICE '143: skema paket-dari-ProcReq siap; % kode paket lama diisi (schema %).', v_filled, v_schema;
END $$;
