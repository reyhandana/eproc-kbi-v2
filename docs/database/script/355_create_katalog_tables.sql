-- =============================================================================
-- 355 — DDL domain E-Katalog (katalog_*)
--
-- Target PostgreSQL:
--   host / database / schema : DB_* / DB_PG_SCHEMA di apps/api/.env
--   schema proyek ini        : eproc
--
-- Prasyarat: vendor, fw_users; md_item opsional (FK ditambah bila ada).
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/355_create_katalog_tables.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel oid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.vendor', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.vendor tidak ditemukan.', v_schema;
    END IF;

    -- ── katalog_item ─────────────────────────────────────────────────────────
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.katalog_item (
            katalog_item_id              UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                    UUID NOT NULL,
            vendor_id                    UUID NOT NULL,
            item_id                      UUID NULL,
            katalog_item_kode            VARCHAR(64) NOT NULL,
            katalog_item_nama            VARCHAR(255) NOT NULL,
            katalog_item_uraian          TEXT NULL,
            katalog_item_satuan          VARCHAR(64) NOT NULL DEFAULT 'unit',
            katalog_item_harga           NUMERIC(18, 2) NOT NULL DEFAULT 0,
            katalog_item_mata_uang       VARCHAR(8) NOT NULL DEFAULT 'IDR',
            katalog_item_min_order       NUMERIC(18, 2) NOT NULL DEFAULT 1,
            katalog_item_lead_time_hari  INTEGER NULL,
            katalog_item_kategori        VARCHAR(128) NULL,
            katalog_item_status          VARCHAR(32) NOT NULL DEFAULT 'draft',
            katalog_item_published_at    TIMESTAMPTZ NULL,
            katalog_item_review_catatan  TEXT NULL,
            created_by                   VARCHAR(50) NULL,
            updated_by                   VARCHAR(50) NULL,
            created_at                   TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                   TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_katalog_item PRIMARY KEY (katalog_item_id),
            CONSTRAINT uk_katalog_item_tenant_vendor_kode UNIQUE (tenant_id, vendor_id, katalog_item_kode),
            CONSTRAINT ck_katalog_item_status CHECK (
                katalog_item_status IN ('draft', 'pending_review', 'published', 'rejected', 'archived')
            ),
            CONSTRAINT ck_katalog_item_harga_nonneg CHECK (katalog_item_harga >= 0),
            CONSTRAINT ck_katalog_item_min_order CHECK (katalog_item_min_order > 0),
            CONSTRAINT fk_katalog_item_vendor FOREIGN KEY (vendor_id)
                REFERENCES %I.vendor (vendor_id) ON DELETE RESTRICT,
            CONSTRAINT fk_katalog_item_created_by FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id) ON DELETE SET NULL,
            CONSTRAINT fk_katalog_item_updated_by FOREIGN KEY (updated_by)
                REFERENCES %I.fw_users (user_id) ON DELETE SET NULL
        )
    $sql$, v_schema, v_schema, v_schema, v_schema);

    IF to_regclass(format('%I.md_item', v_schema)) IS NOT NULL THEN
        v_rel := to_regclass(format('%I.katalog_item', v_schema));
        IF v_rel IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'fk_katalog_item_md_item' AND conrelid = v_rel
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.katalog_item ADD CONSTRAINT fk_katalog_item_md_item
                 FOREIGN KEY (item_id) REFERENCES %I.md_item (item_id) ON DELETE SET NULL',
                v_schema, v_schema
            );
        END IF;
    END IF;

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_katalog_item_tenant_status ON %I.katalog_item (tenant_id, katalog_item_status)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_katalog_item_vendor ON %I.katalog_item (tenant_id, vendor_id)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_katalog_item_nama ON %I.katalog_item (tenant_id, katalog_item_nama)',
        v_schema
    );

    -- ── katalog_item_dokumen ─────────────────────────────────────────────────
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.katalog_item_dokumen (
            katalog_item_dokumen_id   UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                 UUID NOT NULL,
            katalog_item_id           UUID NOT NULL,
            katalog_item_dokumen_nama VARCHAR(255) NOT NULL,
            katalog_item_dokumen_mime VARCHAR(128) NULL,
            katalog_item_dokumen_path TEXT NOT NULL,
            katalog_item_dokumen_jenis VARCHAR(32) NOT NULL DEFAULT 'lain',
            katalog_item_dokumen_urut INTEGER NOT NULL DEFAULT 0,
            created_by                VARCHAR(50) NULL,
            updated_by                VARCHAR(50) NULL,
            created_at                TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_katalog_item_dokumen PRIMARY KEY (katalog_item_dokumen_id),
            CONSTRAINT ck_katalog_item_dokumen_jenis CHECK (
                katalog_item_dokumen_jenis IN ('gambar', 'brosur', 'lain')
            ),
            CONSTRAINT fk_katalog_item_dokumen_item FOREIGN KEY (katalog_item_id)
                REFERENCES %I.katalog_item (katalog_item_id) ON DELETE CASCADE,
            CONSTRAINT fk_katalog_item_dokumen_created_by FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id) ON DELETE SET NULL,
            CONSTRAINT fk_katalog_item_dokumen_updated_by FOREIGN KEY (updated_by)
                REFERENCES %I.fw_users (user_id) ON DELETE SET NULL
        )
    $sql$, v_schema, v_schema, v_schema, v_schema);

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_katalog_item_dokumen_item ON %I.katalog_item_dokumen (katalog_item_id)',
        v_schema
    );

    -- ── katalog_item_riwayat ─────────────────────────────────────────────────
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.katalog_item_riwayat (
            katalog_item_riwayat_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            katalog_item_id         UUID NOT NULL,
            katalog_item_riwayat_dari VARCHAR(32) NULL,
            katalog_item_riwayat_ke   VARCHAR(32) NOT NULL,
            katalog_item_riwayat_catatan TEXT NULL,
            created_by              VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_katalog_item_riwayat PRIMARY KEY (katalog_item_riwayat_id),
            CONSTRAINT fk_katalog_item_riwayat_item FOREIGN KEY (katalog_item_id)
                REFERENCES %I.katalog_item (katalog_item_id) ON DELETE CASCADE,
            CONSTRAINT fk_katalog_item_riwayat_created_by FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id) ON DELETE SET NULL
        )
    $sql$, v_schema, v_schema, v_schema);

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_katalog_item_riwayat_item ON %I.katalog_item_riwayat (katalog_item_id, created_at DESC)',
        v_schema
    );

    -- ── katalog_penawaran (header multi-vendor) ──────────────────────────────
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.katalog_penawaran (
            katalog_penawaran_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                UUID NOT NULL,
            katalog_penawaran_kode   VARCHAR(64) NOT NULL,
            katalog_penawaran_judul  VARCHAR(255) NOT NULL,
            katalog_penawaran_status VARCHAR(32) NOT NULL DEFAULT 'draft',
            katalog_penawaran_tanggal_butuh DATE NULL,
            katalog_penawaran_catatan TEXT NULL,
            unit_id                  UUID NULL,
            created_by               VARCHAR(50) NULL,
            updated_by               VARCHAR(50) NULL,
            created_at               TIMESTAMPTZ NULL DEFAULT now(),
            updated_at               TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_katalog_penawaran PRIMARY KEY (katalog_penawaran_id),
            CONSTRAINT uk_katalog_penawaran_tenant_kode UNIQUE (tenant_id, katalog_penawaran_kode),
            CONSTRAINT ck_katalog_penawaran_status CHECK (
                katalog_penawaran_status IN ('draft', 'dibuka', 'evaluasi', 'selesai', 'batal', 'kedaluwarsa')
            ),
            CONSTRAINT fk_katalog_penawaran_created_by FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id) ON DELETE SET NULL,
            CONSTRAINT fk_katalog_penawaran_updated_by FOREIGN KEY (updated_by)
                REFERENCES %I.fw_users (user_id) ON DELETE SET NULL
        )
    $sql$, v_schema, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.katalog_penawaran_item (
            katalog_penawaran_item_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                 UUID NOT NULL,
            katalog_penawaran_id      UUID NOT NULL,
            katalog_item_id           UUID NULL,
            katalog_penawaran_item_nama VARCHAR(255) NOT NULL,
            katalog_penawaran_item_qty  NUMERIC(18, 2) NOT NULL DEFAULT 1,
            katalog_penawaran_item_satuan VARCHAR(64) NULL,
            katalog_penawaran_item_catatan TEXT NULL,
            katalog_penawaran_item_urut INTEGER NOT NULL DEFAULT 0,
            created_at                TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_katalog_penawaran_item PRIMARY KEY (katalog_penawaran_item_id),
            CONSTRAINT ck_katalog_penawaran_item_qty CHECK (katalog_penawaran_item_qty > 0),
            CONSTRAINT fk_katalog_penawaran_item_hdr FOREIGN KEY (katalog_penawaran_id)
                REFERENCES %I.katalog_penawaran (katalog_penawaran_id) ON DELETE CASCADE,
            CONSTRAINT fk_katalog_penawaran_item_katalog FOREIGN KEY (katalog_item_id)
                REFERENCES %I.katalog_item (katalog_item_id) ON DELETE SET NULL
        )
    $sql$, v_schema, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.katalog_penawaran_vendor (
            katalog_penawaran_vendor_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                   UUID NOT NULL,
            katalog_penawaran_id        UUID NOT NULL,
            vendor_id                   UUID NOT NULL,
            katalog_penawaran_vendor_status VARCHAR(32) NOT NULL DEFAULT 'diundang',
            katalog_penawaran_vendor_total NUMERIC(18, 2) NULL,
            katalog_penawaran_vendor_catatan TEXT NULL,
            updated_at                  TIMESTAMPTZ NULL DEFAULT now(),
            created_at                  TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_katalog_penawaran_vendor PRIMARY KEY (katalog_penawaran_vendor_id),
            CONSTRAINT uk_katalog_penawaran_vendor UNIQUE (katalog_penawaran_id, vendor_id),
            CONSTRAINT ck_katalog_penawaran_vendor_status CHECK (
                katalog_penawaran_vendor_status IN (
                    'diundang', 'ditawarkan', 'revisi', 'terpilih',
                    'tidak_terpilih', 'ditolak_vendor', 'tidak_menjawab'
                )
            ),
            CONSTRAINT fk_katalog_penawaran_vendor_hdr FOREIGN KEY (katalog_penawaran_id)
                REFERENCES %I.katalog_penawaran (katalog_penawaran_id) ON DELETE CASCADE,
            CONSTRAINT fk_katalog_penawaran_vendor_vendor FOREIGN KEY (vendor_id)
                REFERENCES %I.vendor (vendor_id) ON DELETE RESTRICT
        )
    $sql$, v_schema, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.katalog_penawaran_vendor_item (
            katalog_penawaran_vendor_item_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                       UUID NOT NULL,
            katalog_penawaran_vendor_id     UUID NOT NULL,
            katalog_penawaran_item_id       UUID NOT NULL,
            katalog_penawaran_vendor_item_harga NUMERIC(18, 2) NOT NULL DEFAULT 0,
            katalog_penawaran_vendor_item_qty   NUMERIC(18, 2) NOT NULL DEFAULT 1,
            katalog_penawaran_vendor_item_catatan TEXT NULL,
            CONSTRAINT pk_katalog_penawaran_vendor_item PRIMARY KEY (katalog_penawaran_vendor_item_id),
            CONSTRAINT uk_katalog_penawaran_vendor_item UNIQUE (katalog_penawaran_vendor_id, katalog_penawaran_item_id),
            CONSTRAINT ck_katalog_penawaran_vendor_item_harga CHECK (katalog_penawaran_vendor_item_harga >= 0),
            CONSTRAINT fk_katalog_penawaran_vendor_item_pv FOREIGN KEY (katalog_penawaran_vendor_id)
                REFERENCES %I.katalog_penawaran_vendor (katalog_penawaran_vendor_id) ON DELETE CASCADE,
            CONSTRAINT fk_katalog_penawaran_vendor_item_pi FOREIGN KEY (katalog_penawaran_item_id)
                REFERENCES %I.katalog_penawaran_item (katalog_penawaran_item_id) ON DELETE CASCADE
        )
    $sql$, v_schema, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.katalog_penawaran_riwayat (
            katalog_penawaran_riwayat_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                    UUID NOT NULL,
            katalog_penawaran_id         UUID NOT NULL,
            katalog_penawaran_riwayat_dari VARCHAR(32) NULL,
            katalog_penawaran_riwayat_ke   VARCHAR(32) NOT NULL,
            katalog_penawaran_riwayat_catatan TEXT NULL,
            created_by                   VARCHAR(50) NULL,
            created_at                   TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_katalog_penawaran_riwayat PRIMARY KEY (katalog_penawaran_riwayat_id),
            CONSTRAINT fk_katalog_penawaran_riwayat_hdr FOREIGN KEY (katalog_penawaran_id)
                REFERENCES %I.katalog_penawaran (katalog_penawaran_id) ON DELETE CASCADE,
            CONSTRAINT fk_katalog_penawaran_riwayat_created_by FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id) ON DELETE SET NULL
        )
    $sql$, v_schema, v_schema, v_schema);

    -- ── katalog_kontrak ──────────────────────────────────────────────────────
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.katalog_kontrak (
            katalog_kontrak_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                UUID NOT NULL,
            katalog_kontrak_kode     VARCHAR(64) NOT NULL,
            katalog_kontrak_judul    VARCHAR(255) NOT NULL,
            katalog_kontrak_status   VARCHAR(32) NOT NULL DEFAULT 'draft',
            katalog_kontrak_sumber   VARCHAR(32) NOT NULL,
            katalog_penawaran_id     UUID NULL,
            vendor_id                UUID NOT NULL,
            katalog_kontrak_nilai    NUMERIC(18, 2) NOT NULL DEFAULT 0,
            katalog_kontrak_mulai    DATE NULL,
            katalog_kontrak_akhir    DATE NULL,
            katalog_kontrak_catatan  TEXT NULL,
            created_by               VARCHAR(50) NULL,
            updated_by               VARCHAR(50) NULL,
            created_at               TIMESTAMPTZ NULL DEFAULT now(),
            updated_at               TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_katalog_kontrak PRIMARY KEY (katalog_kontrak_id),
            CONSTRAINT uk_katalog_kontrak_tenant_kode UNIQUE (tenant_id, katalog_kontrak_kode),
            CONSTRAINT ck_katalog_kontrak_status CHECK (
                katalog_kontrak_status IN ('draft', 'aktif', 'selesai', 'batal')
            ),
            CONSTRAINT ck_katalog_kontrak_sumber CHECK (
                katalog_kontrak_sumber IN ('langsung', 'penawaran')
            ),
            CONSTRAINT ck_katalog_kontrak_nilai CHECK (katalog_kontrak_nilai >= 0),
            CONSTRAINT fk_katalog_kontrak_vendor FOREIGN KEY (vendor_id)
                REFERENCES %I.vendor (vendor_id) ON DELETE RESTRICT,
            CONSTRAINT fk_katalog_kontrak_penawaran FOREIGN KEY (katalog_penawaran_id)
                REFERENCES %I.katalog_penawaran (katalog_penawaran_id) ON DELETE SET NULL,
            CONSTRAINT fk_katalog_kontrak_created_by FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id) ON DELETE SET NULL,
            CONSTRAINT fk_katalog_kontrak_updated_by FOREIGN KEY (updated_by)
                REFERENCES %I.fw_users (user_id) ON DELETE SET NULL
        )
    $sql$, v_schema, v_schema, v_schema, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.katalog_kontrak_item (
            katalog_kontrak_item_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            katalog_kontrak_id      UUID NOT NULL,
            katalog_item_id         UUID NULL,
            katalog_kontrak_item_nama VARCHAR(255) NOT NULL,
            katalog_kontrak_item_qty  NUMERIC(18, 2) NOT NULL DEFAULT 1,
            katalog_kontrak_item_satuan VARCHAR(64) NULL,
            katalog_kontrak_item_harga NUMERIC(18, 2) NOT NULL DEFAULT 0,
            katalog_kontrak_item_urut INTEGER NOT NULL DEFAULT 0,
            CONSTRAINT pk_katalog_kontrak_item PRIMARY KEY (katalog_kontrak_item_id),
            CONSTRAINT fk_katalog_kontrak_item_hdr FOREIGN KEY (katalog_kontrak_id)
                REFERENCES %I.katalog_kontrak (katalog_kontrak_id) ON DELETE CASCADE,
            CONSTRAINT fk_katalog_kontrak_item_katalog FOREIGN KEY (katalog_item_id)
                REFERENCES %I.katalog_item (katalog_item_id) ON DELETE SET NULL
        )
    $sql$, v_schema, v_schema, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.katalog_kontrak_dokumen (
            katalog_kontrak_dokumen_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            katalog_kontrak_id         UUID NOT NULL,
            katalog_kontrak_dokumen_nama VARCHAR(255) NOT NULL,
            katalog_kontrak_dokumen_mime VARCHAR(128) NULL,
            katalog_kontrak_dokumen_path TEXT NOT NULL,
            created_by                 VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_katalog_kontrak_dokumen PRIMARY KEY (katalog_kontrak_dokumen_id),
            CONSTRAINT fk_katalog_kontrak_dokumen_hdr FOREIGN KEY (katalog_kontrak_id)
                REFERENCES %I.katalog_kontrak (katalog_kontrak_id) ON DELETE CASCADE,
            CONSTRAINT fk_katalog_kontrak_dokumen_created_by FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id) ON DELETE SET NULL
        )
    $sql$, v_schema, v_schema, v_schema);

    RAISE NOTICE '355: tabel katalog_* siap di schema %', v_schema;
END $$;
