-- =============================================================================
-- 331 — Tabel berita, kategori berjenjang, dan sasaran pembaca
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: CREATE IF NOT EXISTS, seed ON CONFLICT DO NOTHING.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/331_create_berita_tables.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_actor text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.berita_kategori (
            berita_kategori_id    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id             UUID NOT NULL,
            parent_id             UUID NULL,
            berita_kategori_kode  VARCHAR(64) NOT NULL,
            berita_kategori_nama  VARCHAR(200) NOT NULL,
            berita_kategori_aktif SMALLINT NOT NULL DEFAULT 1,
            created_by            VARCHAR(50) NULL,
            updated_by            VARCHAR(50) NULL,
            created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_berita_kategori PRIMARY KEY (berita_kategori_id),
            CONSTRAINT uq_berita_kategori_kode UNIQUE (tenant_id, berita_kategori_kode)
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.berita (
            berita_id            UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            berita_kategori_id   UUID NULL,
            berita_nomor         VARCHAR(40) NOT NULL,
            berita_jenis         VARCHAR(20) NOT NULL,
            berita_judul         VARCHAR(512) NOT NULL,
            berita_slug          VARCHAR(200) NOT NULL,
            berita_ringkasan     VARCHAR(1024) NULL,
            berita_isi           TEXT NULL,
            berita_sampul        VARCHAR(512) NULL,
            berita_status        VARCHAR(20) NOT NULL DEFAULT 'draf',
            berita_sematkan      SMALLINT NOT NULL DEFAULT 0,
            berita_terbit_pada   TIMESTAMPTZ NULL,
            berita_tayang_mulai  TIMESTAMPTZ NULL,
            berita_tayang_selesai TIMESTAMPTZ NULL,
            created_by           VARCHAR(50) NULL,
            updated_by           VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_berita PRIMARY KEY (berita_id),
            CONSTRAINT uq_berita_nomor UNIQUE (tenant_id, berita_nomor),
            CONSTRAINT uq_berita_slug UNIQUE (tenant_id, berita_slug),
            CONSTRAINT chk_berita_jenis CHECK (berita_jenis IN ('berita', 'pengumuman')),
            CONSTRAINT chk_berita_status CHECK (berita_status IN ('draf', 'terbit', 'arsip'))
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.berita_audiens (
            berita_audiens_id    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            berita_id            UUID NOT NULL,
            berita_audiens_jenis VARCHAR(32) NOT NULL,
            berita_audiens_ref   UUID NULL,
            berita_audiens_teks  VARCHAR(200) NULL,
            created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_berita_audiens PRIMARY KEY (berita_audiens_id),
            CONSTRAINT chk_berita_audiens_jenis CHECK (berita_audiens_jenis IN (
                'publik', 'unit_semua', 'unit', 'vendor_semua', 'vendor_kategori',
                'vendor_pengadaan_aktif', 'vendor_pengadaan'
            ))
        )
    $sql$, v_schema);

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS ix_berita_tenant_status ON %I.berita (tenant_id, berita_status, berita_terbit_pada DESC)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS ix_berita_audiens_berita ON %I.berita_audiens (berita_id, berita_audiens_jenis)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS ix_berita_kategori_parent ON %I.berita_kategori (tenant_id, parent_id)',
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_berita_kategori_parent'
          AND connamespace = v_schema::regnamespace
    ) THEN
        EXECUTE format(
            'ALTER TABLE %1$I.berita_kategori ADD CONSTRAINT fk_berita_kategori_parent FOREIGN KEY (parent_id) REFERENCES %1$I.berita_kategori (berita_kategori_id) ON UPDATE CASCADE ON DELETE RESTRICT',
            v_schema
        );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_berita_kategori'
          AND connamespace = v_schema::regnamespace
    ) THEN
        EXECUTE format(
            'ALTER TABLE %1$I.berita ADD CONSTRAINT fk_berita_kategori FOREIGN KEY (berita_kategori_id) REFERENCES %1$I.berita_kategori (berita_kategori_id) ON UPDATE CASCADE ON DELETE RESTRICT',
            v_schema
        );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_berita_audiens_berita'
          AND connamespace = v_schema::regnamespace
    ) THEN
        EXECUTE format(
            'ALTER TABLE %1$I.berita_audiens ADD CONSTRAINT fk_berita_audiens_berita FOREIGN KEY (berita_id) REFERENCES %1$I.berita (berita_id) ON UPDATE CASCADE ON DELETE CASCADE',
            v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;
    v_actor := COALESCE(v_actor, 'system');

    EXECUTE format($sql$
        INSERT INTO %1$I.berita_kategori (
            tenant_id, berita_kategori_kode, berita_kategori_nama, berita_kategori_aktif, created_by, updated_by
        )
        SELECT t.tenant_id, s.kode, s.nama, 1, %2$L, %2$L
        FROM (
            SELECT DISTINCT tenant_id FROM %1$I.organisasi
            UNION
            SELECT tenant_id FROM %1$I.tenant_config
        ) t
        CROSS JOIN (VALUES
            ('01', 'Berita'),
            ('01.01', 'Informasi umum'),
            ('02', 'Pengumuman'),
            ('02.01', 'Pengumuman pengadaan')
        ) AS s(kode, nama)
        ON CONFLICT (tenant_id, berita_kategori_kode) DO NOTHING
    $sql$, v_schema, v_actor);

    EXECUTE format($sql$
        UPDATE %1$I.berita_kategori AS child
        SET parent_id = parent.berita_kategori_id
        FROM %1$I.berita_kategori AS parent
        WHERE child.tenant_id = parent.tenant_id
          AND child.parent_id IS NULL
          AND child.berita_kategori_kode LIKE parent.berita_kategori_kode || '.%%'
          AND strpos(substr(child.berita_kategori_kode, length(parent.berita_kategori_kode) + 2), '.') = 0
    $sql$, v_schema);
END $$;
