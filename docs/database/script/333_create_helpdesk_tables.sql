-- =============================================================================
-- 333 — Tabel helpdesk: kategori, tiket, balasan, lampiran
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: CREATE IF NOT EXISTS, seed ON CONFLICT DO NOTHING.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/333_create_helpdesk_tables.sql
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
        CREATE TABLE IF NOT EXISTS %1$I.helpdesk_kategori (
            helpdesk_kategori_id    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            helpdesk_kategori_kode  VARCHAR(32) NOT NULL,
            helpdesk_kategori_nama  VARCHAR(128) NOT NULL,
            helpdesk_kategori_aktif SMALLINT NOT NULL DEFAULT 1,
            helpdesk_kategori_urut  INTEGER NOT NULL DEFAULT 0,
            created_by              VARCHAR(50) NULL,
            updated_by              VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_helpdesk_kategori PRIMARY KEY (helpdesk_kategori_id),
            CONSTRAINT uq_helpdesk_kategori_kode UNIQUE (tenant_id, helpdesk_kategori_kode)
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.helpdesk_tiket (
            helpdesk_tiket_id         UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                 UUID NOT NULL,
            vendor_id                 UUID NOT NULL,
            helpdesk_kategori_id      UUID NULL,
            paket_id                  UUID NULL,
            helpdesk_tiket_kode       VARCHAR(32) NOT NULL,
            helpdesk_tiket_judul      VARCHAR(255) NOT NULL,
            helpdesk_tiket_isi        TEXT NOT NULL DEFAULT '',
            helpdesk_tiket_prioritas  VARCHAR(16) NOT NULL DEFAULT 'normal',
            helpdesk_tiket_status     VARCHAR(32) NOT NULL DEFAULT 'draft',
            helpdesk_tiket_diajukan_pada TIMESTAMPTZ NULL,
            helpdesk_tiket_selesai_pada  TIMESTAMPTZ NULL,
            created_by                VARCHAR(50) NULL,
            updated_by                VARCHAR(50) NULL,
            created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_helpdesk_tiket PRIMARY KEY (helpdesk_tiket_id),
            CONSTRAINT uq_helpdesk_tiket_kode UNIQUE (tenant_id, helpdesk_tiket_kode),
            CONSTRAINT chk_helpdesk_tiket_prioritas CHECK (
                helpdesk_tiket_prioritas IN ('rendah', 'normal', 'tinggi', 'mendesak')
            ),
            CONSTRAINT chk_helpdesk_tiket_status CHECK (
                helpdesk_tiket_status IN (
                    'draft', 'terbuka', 'diproses', 'menunggu_vendor',
                    'menunggu_pengadaan', 'selesai', 'ditutup'
                )
            )
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.helpdesk_balasan (
            helpdesk_balasan_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                    UUID NOT NULL,
            helpdesk_tiket_id            UUID NOT NULL,
            helpdesk_balasan_pihak       VARCHAR(16) NOT NULL,
            helpdesk_balasan_isi         TEXT NOT NULL DEFAULT '',
            helpdesk_balasan_status_dari VARCHAR(32) NULL,
            helpdesk_balasan_status_ke   VARCHAR(32) NOT NULL,
            created_by                   VARCHAR(50) NULL,
            created_at                   TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_helpdesk_balasan PRIMARY KEY (helpdesk_balasan_id),
            CONSTRAINT chk_helpdesk_balasan_pihak CHECK (helpdesk_balasan_pihak IN ('vendor', 'pengadaan'))
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.helpdesk_lampiran (
            helpdesk_lampiran_id    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            helpdesk_tiket_id       UUID NOT NULL,
            helpdesk_balasan_id     UUID NULL,
            helpdesk_lampiran_nama  VARCHAR(255) NOT NULL,
            helpdesk_lampiran_url   TEXT NOT NULL,
            helpdesk_lampiran_mime  VARCHAR(128) NOT NULL,
            helpdesk_lampiran_ukuran INTEGER NOT NULL DEFAULT 0,
            created_by              VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT pk_helpdesk_lampiran PRIMARY KEY (helpdesk_lampiran_id)
        )
    $sql$, v_schema);

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS ix_helpdesk_tiket_tenant_status ON %I.helpdesk_tiket (tenant_id, helpdesk_tiket_status, updated_at DESC)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS ix_helpdesk_tiket_vendor ON %I.helpdesk_tiket (tenant_id, vendor_id)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS ix_helpdesk_balasan_tiket ON %I.helpdesk_balasan (helpdesk_tiket_id, created_at)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS ix_helpdesk_lampiran_tiket ON %I.helpdesk_lampiran (helpdesk_tiket_id)',
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_helpdesk_tiket_vendor' AND connamespace = v_schema::regnamespace
    ) THEN
        EXECUTE format(
            'ALTER TABLE %1$I.helpdesk_tiket ADD CONSTRAINT fk_helpdesk_tiket_vendor FOREIGN KEY (vendor_id) REFERENCES %1$I.vendor (vendor_id) ON UPDATE CASCADE ON DELETE RESTRICT',
            v_schema
        );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_helpdesk_tiket_kategori' AND connamespace = v_schema::regnamespace
    ) THEN
        EXECUTE format(
            'ALTER TABLE %1$I.helpdesk_tiket ADD CONSTRAINT fk_helpdesk_tiket_kategori FOREIGN KEY (helpdesk_kategori_id) REFERENCES %1$I.helpdesk_kategori (helpdesk_kategori_id) ON UPDATE CASCADE ON DELETE RESTRICT',
            v_schema
        );
    END IF;
    IF to_regclass(format('%I.paket', v_schema)) IS NOT NULL
       AND NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'fk_helpdesk_tiket_paket' AND connamespace = v_schema::regnamespace
       ) THEN
        EXECUTE format(
            'ALTER TABLE %1$I.helpdesk_tiket ADD CONSTRAINT fk_helpdesk_tiket_paket FOREIGN KEY (paket_id) REFERENCES %1$I.paket (paket_id) ON UPDATE CASCADE ON DELETE SET NULL',
            v_schema
        );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_helpdesk_balasan_tiket' AND connamespace = v_schema::regnamespace
    ) THEN
        EXECUTE format(
            'ALTER TABLE %1$I.helpdesk_balasan ADD CONSTRAINT fk_helpdesk_balasan_tiket FOREIGN KEY (helpdesk_tiket_id) REFERENCES %1$I.helpdesk_tiket (helpdesk_tiket_id) ON UPDATE CASCADE ON DELETE CASCADE',
            v_schema
        );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_helpdesk_lampiran_tiket' AND connamespace = v_schema::regnamespace
    ) THEN
        EXECUTE format(
            'ALTER TABLE %1$I.helpdesk_lampiran ADD CONSTRAINT fk_helpdesk_lampiran_tiket FOREIGN KEY (helpdesk_tiket_id) REFERENCES %1$I.helpdesk_tiket (helpdesk_tiket_id) ON UPDATE CASCADE ON DELETE CASCADE',
            v_schema
        );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_helpdesk_lampiran_balasan' AND connamespace = v_schema::regnamespace
    ) THEN
        EXECUTE format(
            'ALTER TABLE %1$I.helpdesk_lampiran ADD CONSTRAINT fk_helpdesk_lampiran_balasan FOREIGN KEY (helpdesk_balasan_id) REFERENCES %1$I.helpdesk_balasan (helpdesk_balasan_id) ON UPDATE CASCADE ON DELETE SET NULL',
            v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;
    v_actor := COALESCE(v_actor, 'system');

    EXECUTE format($sql$
        INSERT INTO %1$I.helpdesk_kategori (
            tenant_id, helpdesk_kategori_kode, helpdesk_kategori_nama, helpdesk_kategori_aktif, helpdesk_kategori_urut, created_by, updated_by
        )
        SELECT t.tenant_id, s.kode, s.nama, 1, s.urut, %2$L, %2$L
        FROM (
            SELECT DISTINCT tenant_id FROM %1$I.organisasi
            UNION
            SELECT tenant_id FROM %1$I.tenant_config
        ) AS t
        CROSS JOIN (VALUES
            ('AKUN', 'Akun dan akses', 1),
            ('DOKUMEN', 'Dokumen kualifikasi', 2),
            ('PENGADAAN', 'Pengadaan', 3),
            ('PENAWARAN', 'Penawaran', 4),
            ('KONTRAK', 'Kontrak', 5),
            ('SISTEM', 'Teknis sistem', 6),
            ('LAINNYA', 'Lainnya', 7)
        ) AS s(kode, nama, urut)
        ON CONFLICT (tenant_id, helpdesk_kategori_kode) DO NOTHING
    $sql$, v_schema, v_actor);
END $$;
