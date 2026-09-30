-- =============================================================================
-- 136 — Vendor entry bertab: kolom baru vendor/vendor_dokumen + tabel anak
--        (alamat, pengurus, bank, pengalaman) + kode vendor data lama
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 034 (tabel vendor)
-- Semua perubahan ADITIF (kolom nullable / tabel baru) — modul lain yang memakai
-- vendor, vendor_user, vendor_detail tidak terpengaruh.
--
-- Berkas (logo, KOP, NIB, izin, akta, KTP pengurus, pengalaman) disimpan sebagai
-- tautan/path teks (belum ada unggah berkas).
--
-- Idempoten: IF NOT EXISTS; kode vendor hanya diisi untuk baris yang masih kosong.
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/136_alter_vendor_entry.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_filled int := 0;
    v_tbl text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.vendor', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.vendor tidak ditemukan (jalankan 034).', v_schema;
    END IF;

    -- ── vendor: identitas, kontak, pajak, klasifikasi ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.vendor
            ADD COLUMN IF NOT EXISTS vendor_kode VARCHAR(32) NULL,
            ADD COLUMN IF NOT EXISTS vendor_tipe VARCHAR(16) NOT NULL DEFAULT 'badan',
            ADD COLUMN IF NOT EXISTS vendor_email VARCHAR(255) NULL,
            ADD COLUMN IF NOT EXISTS vendor_telp VARCHAR(64) NULL,
            ADD COLUMN IF NOT EXISTS vendor_fax VARCHAR(64) NULL,
            ADD COLUMN IF NOT EXISTS vendor_wa VARCHAR(64) NULL,
            ADD COLUMN IF NOT EXISTS vendor_web VARCHAR(255) NULL,
            ADD COLUMN IF NOT EXISTS vendor_provinsi VARCHAR(128) NULL,
            ADD COLUMN IF NOT EXISTS vendor_kabupaten VARCHAR(128) NULL,
            ADD COLUMN IF NOT EXISTS vendor_kecamatan VARCHAR(128) NULL,
            ADD COLUMN IF NOT EXISTS vendor_kode_pos VARCHAR(16) NULL,
            ADD COLUMN IF NOT EXISTS vendor_latitude NUMERIC(10,7) NULL,
            ADD COLUMN IF NOT EXISTS vendor_longitude NUMERIC(10,7) NULL,
            ADD COLUMN IF NOT EXISTS vendor_kantor_pusat BOOLEAN NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS vendor_npwp_nama VARCHAR(255) NULL,
            ADD COLUMN IF NOT EXISTS vendor_npwp_alamat TEXT NULL,
            ADD COLUMN IF NOT EXISTS vendor_pkp BOOLEAN NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS vendor_currency VARCHAR(16)[] NULL,
            ADD COLUMN IF NOT EXISTS vendor_jenis VARCHAR(64)[] NULL,
            ADD COLUMN IF NOT EXISTS vendor_klasifikasi_usaha VARCHAR(64)[] NULL,
            ADD COLUMN IF NOT EXISTS vendor_logo_url TEXT NULL,
            ADD COLUMN IF NOT EXISTS vendor_kop_url TEXT NULL
    $sql$, v_schema);

    -- Pembatas nilai tipe vendor + kode vendor unik per tenant.
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendor_tipe' AND conrelid = format('%I.vendor', v_schema)::regclass
    ) THEN
        EXECUTE format($sql$ ALTER TABLE %I.vendor ADD CONSTRAINT chk_vendor_tipe CHECK (vendor_tipe IN ('badan', 'perorangan')) $sql$, v_schema);
    END IF;
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_vendor_tenant_kode ON %I.vendor (tenant_id, vendor_kode) WHERE vendor_kode IS NOT NULL $sql$,
        v_schema
    );

    -- ── vendor_dokumen: kategori (nib|izin|akta) + metadata surat ──
    IF to_regclass(format('%I.vendor_dokumen', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            ALTER TABLE %1$I.vendor_dokumen
                ADD COLUMN IF NOT EXISTS vendor_dokumen_kategori VARCHAR(16) NOT NULL DEFAULT 'izin',
                ADD COLUMN IF NOT EXISTS vendor_dokumen_nomor VARCHAR(128) NULL,
                ADD COLUMN IF NOT EXISTS vendor_dokumen_pemberi VARCHAR(255) NULL,
                ADD COLUMN IF NOT EXISTS vendor_dokumen_tgl_dibuat DATE NULL,
                ADD COLUMN IF NOT EXISTS vendor_dokumen_tgl_terbit DATE NULL,
                ADD COLUMN IF NOT EXISTS vendor_dokumen_tempat VARCHAR(255) NULL,
                ADD COLUMN IF NOT EXISTS vendor_dokumen_keterangan TEXT NULL
        $sql$, v_schema);
        -- URL berkas boleh kosong saat baru dicatat (tautan menyusul).
        EXECUTE format($sql$ ALTER TABLE %I.vendor_dokumen ALTER COLUMN vendor_dokumen_url DROP NOT NULL $sql$, v_schema);
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'chk_vendor_dokumen_kategori' AND conrelid = format('%I.vendor_dokumen', v_schema)::regclass
        ) THEN
            EXECUTE format($sql$ ALTER TABLE %I.vendor_dokumen ADD CONSTRAINT chk_vendor_dokumen_kategori CHECK (vendor_dokumen_kategori IN ('nib', 'izin', 'akta')) $sql$, v_schema);
        END IF;
    END IF;

    -- ── Tabel anak baru ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.vendor_alamat (
            vendor_alamat_id   UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id          UUID NOT NULL,
            vendor_id          UUID NOT NULL,
            vendor_alamat_tipe VARCHAR(16) NOT NULL,
            jalan              TEXT NULL,
            blok               VARCHAR(128) NULL,
            kota               VARCHAR(128) NULL,
            kabupaten          VARCHAR(128) NULL,
            provinsi           VARCHAR(128) NULL,
            negara             VARCHAR(64) NOT NULL DEFAULT 'ID',
            kode_pos           VARCHAR(16) NULL,
            gedung_lantai_ruang VARCHAR(255) NULL,
            created_by         VARCHAR(50) NULL,
            updated_by         VARCHAR(50) NULL,
            created_at         TIMESTAMPTZ NULL DEFAULT now(),
            updated_at         TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_vendor_alamat PRIMARY KEY (vendor_alamat_id),
            CONSTRAINT chk_vendor_alamat_tipe CHECK (vendor_alamat_tipe IN ('kantor', 'gudang')),
            CONSTRAINT uk_vendor_alamat_tipe UNIQUE (vendor_id, vendor_alamat_tipe),
            CONSTRAINT fk_vendor_alamat_vendor FOREIGN KEY (vendor_id) REFERENCES %1$I.vendor (vendor_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.vendor_pengurus (
            vendor_pengurus_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id          UUID NOT NULL,
            vendor_id          UUID NOT NULL,
            nama               VARCHAR(255) NOT NULL,
            jenis_kepemilikan  VARCHAR(64) NULL,
            kewarganegaraan    VARCHAR(8) NULL,
            no_identitas       VARCHAR(64) NULL,
            npwp               VARCHAR(32) NULL,
            jabatan            VARCHAR(128) NULL,
            alamat             TEXT NULL,
            saham              NUMERIC(6,2) NULL,
            is_owner           BOOLEAN NOT NULL DEFAULT false,
            lampiran_url       TEXT NULL,
            created_by         VARCHAR(50) NULL,
            updated_by         VARCHAR(50) NULL,
            created_at         TIMESTAMPTZ NULL DEFAULT now(),
            updated_at         TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_vendor_pengurus PRIMARY KEY (vendor_pengurus_id),
            CONSTRAINT fk_vendor_pengurus_vendor FOREIGN KEY (vendor_id) REFERENCES %1$I.vendor (vendor_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.vendor_bank (
            vendor_bank_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id      UUID NOT NULL,
            vendor_id      UUID NOT NULL,
            nomor_rekening VARCHAR(64) NOT NULL,
            nama_bank      VARCHAR(128) NOT NULL,
            pemilik        VARCHAR(255) NOT NULL,
            cabang         VARCHAR(128) NULL,
            created_by     VARCHAR(50) NULL,
            updated_by     VARCHAR(50) NULL,
            created_at     TIMESTAMPTZ NULL DEFAULT now(),
            updated_at     TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_vendor_bank PRIMARY KEY (vendor_bank_id),
            CONSTRAINT fk_vendor_bank_vendor FOREIGN KEY (vendor_id) REFERENCES %1$I.vendor (vendor_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.vendor_pengalaman (
            vendor_pengalaman_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            vendor_id            UUID NOT NULL,
            nama_kontrak         VARCHAR(255) NOT NULL,
            no_spk               VARCHAR(128) NULL,
            tgl_mulai            DATE NULL,
            tgl_akhir            DATE NULL,
            tgl_serah_terima     DATE NULL,
            nilai                NUMERIC(18,2) NULL,
            kategori             VARCHAR(128) NULL,
            tahun_selesai        INTEGER NULL,
            alamat               TEXT NULL,
            negara               VARCHAR(64) NULL,
            provinsi             VARCHAR(128) NULL,
            kabupaten            VARCHAR(128) NULL,
            instansi             VARCHAR(255) NULL,
            uraian               TEXT NULL,
            ruang_lingkup        TEXT NULL,
            klasifikasi          JSONB NULL,
            lampiran_url         TEXT NULL,
            created_by           VARCHAR(50) NULL,
            updated_by           VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NULL DEFAULT now(),
            updated_at           TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_vendor_pengalaman PRIMARY KEY (vendor_pengalaman_id),
            CONSTRAINT fk_vendor_pengalaman_vendor FOREIGN KEY (vendor_id) REFERENCES %1$I.vendor (vendor_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);

    FOREACH v_tbl IN ARRAY ARRAY['vendor_alamat', 'vendor_pengurus', 'vendor_bank', 'vendor_pengalaman']
    LOOP
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%2$s_vendor ON %1$I.%2$I (tenant_id, vendor_id)', v_schema, v_tbl);
    END LOOP;

    -- ── Kode vendor data lama: VND-{urut 4 digit} per tenant menurut created_at ──
    EXECUTE format(
        $sql$
        WITH base AS (
            SELECT tenant_id,
                   COALESCE(MAX(NULLIF(substring(vendor_kode FROM '(\d+)$'), '')::int), 0) AS max_urut
            FROM %1$I.vendor GROUP BY tenant_id
        ),
        todo AS (
            SELECT vendor_id, tenant_id,
                   row_number() OVER (PARTITION BY tenant_id ORDER BY created_at, vendor_id) AS rn
            FROM %1$I.vendor WHERE vendor_kode IS NULL
        )
        UPDATE %1$I.vendor v
        SET vendor_kode = 'VND-' || lpad((b.max_urut + t.rn)::text, 4, '0')
        FROM todo t JOIN base b ON b.tenant_id = t.tenant_id
        WHERE v.vendor_id = t.vendor_id
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_filled = ROW_COUNT;

    RAISE NOTICE '136: skema vendor entry siap; % kode vendor lama diisi (schema %).', v_filled, v_schema;
END $$;
