-- =============================================================================
-- 038 — DDL domain: tabel prakondisi (prinsip + anggaran) — Plan 07 Fase 2
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- Produces: prinsip, prinsip_dokumen, anggaran, anggaran_dokumen
-- Juga: FK opsional usulan.prinsip_id / usulan.anggaran_id bila tabel usulan ada
--
-- Prasyarat: schema + fw_users
-- Idempoten: CREATE IF NOT EXISTS / cek constraint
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
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan.', v_schema;
    END IF;

    -- prinsip
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.prinsip (
            prinsip_id        UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id         UUID NOT NULL,
            unit_id           VARCHAR(50) NULL,
            prinsip_judul     VARCHAR(255) NOT NULL,
            prinsip_deskripsi TEXT NULL,
            prinsip_lokasi    VARCHAR(255) NULL,
            prinsip_pagu      NUMERIC(18,2) NULL,
            prinsip_status    VARCHAR(32) NOT NULL DEFAULT 'draft',
            created_by        VARCHAR(50) NULL,
            updated_by        VARCHAR(50) NULL,
            approved_by       VARCHAR(50) NULL,
            created_at        TIMESTAMPTZ NULL DEFAULT now(),
            updated_at        TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_prinsip PRIMARY KEY (prinsip_id)
        )
        $sql$,
        v_schema
    );

    -- prinsip_dokumen
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.prinsip_dokumen (
            prinsip_dokumen_id    UUID NOT NULL DEFAULT gen_random_uuid(),
            prinsip_id            UUID NOT NULL,
            tenant_id             UUID NOT NULL,
            prinsip_dokumen_jenis VARCHAR(64) NOT NULL,
            prinsip_dokumen_url   TEXT NOT NULL,
            prinsip_dokumen_nama  VARCHAR(255) NULL,
            created_by            VARCHAR(50) NULL,
            updated_by            VARCHAR(50) NULL,
            approved_by           VARCHAR(50) NULL,
            created_at            TIMESTAMPTZ NULL DEFAULT now(),
            updated_at            TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_prinsip_dokumen PRIMARY KEY (prinsip_dokumen_id)
        )
        $sql$,
        v_schema
    );

    -- anggaran
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.anggaran (
            anggaran_id        UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id          UUID NOT NULL,
            unit_id            VARCHAR(50) NULL,
            anggaran_judul     VARCHAR(255) NOT NULL,
            anggaran_deskripsi TEXT NULL,
            anggaran_nilai     NUMERIC(18,2) NULL,
            anggaran_status    VARCHAR(32) NOT NULL DEFAULT 'draft',
            created_by         VARCHAR(50) NULL,
            updated_by         VARCHAR(50) NULL,
            approved_by        VARCHAR(50) NULL,
            created_at         TIMESTAMPTZ NULL DEFAULT now(),
            updated_at         TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_anggaran PRIMARY KEY (anggaran_id)
        )
        $sql$,
        v_schema
    );

    -- anggaran_dokumen
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.anggaran_dokumen (
            anggaran_dokumen_id    UUID NOT NULL DEFAULT gen_random_uuid(),
            anggaran_id            UUID NOT NULL,
            tenant_id              UUID NOT NULL,
            anggaran_dokumen_jenis VARCHAR(64) NOT NULL,
            anggaran_dokumen_url   TEXT NOT NULL,
            anggaran_dokumen_nama  VARCHAR(255) NULL,
            created_by             VARCHAR(50) NULL,
            updated_by             VARCHAR(50) NULL,
            approved_by            VARCHAR(50) NULL,
            created_at             TIMESTAMPTZ NULL DEFAULT now(),
            updated_at             TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_anggaran_dokumen PRIMARY KEY (anggaran_dokumen_id)
        )
        $sql$,
        v_schema
    );

    -- FK dokumen → header
    v_rel := to_regclass(format('%I.prinsip_dokumen', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_prinsip_dokumen_prinsip' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.prinsip_dokumen ADD CONSTRAINT fk_prinsip_dokumen_prinsip
             FOREIGN KEY (prinsip_id) REFERENCES %I.prinsip (prinsip_id) ON DELETE CASCADE ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;
    v_rel := to_regclass(format('%I.anggaran_dokumen', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_anggaran_dokumen_anggaran' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.anggaran_dokumen ADD CONSTRAINT fk_anggaran_dokumen_anggaran
             FOREIGN KEY (anggaran_id) REFERENCES %I.anggaran (anggaran_id) ON DELETE CASCADE ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    -- CHECK status / pagu
    v_rel := to_regclass(format('%I.prinsip', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_prinsip_status' AND conrelid = v_rel) THEN
        EXECUTE format(
            $sql$ ALTER TABLE %I.prinsip ADD CONSTRAINT chk_prinsip_status
            CHECK (prinsip_status IN ('draft','koreksi','menunggu_approval','ditandatangani','rejected')) $sql$,
            v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_prinsip_pagu' AND conrelid = v_rel) THEN
        EXECUTE format(
            $sql$ ALTER TABLE %I.prinsip ADD CONSTRAINT chk_prinsip_pagu
            CHECK (prinsip_pagu IS NULL OR prinsip_pagu >= 0) $sql$,
            v_schema
        );
    END IF;
    v_rel := to_regclass(format('%I.anggaran', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_anggaran_status' AND conrelid = v_rel) THEN
        EXECUTE format(
            $sql$ ALTER TABLE %I.anggaran ADD CONSTRAINT chk_anggaran_status
            CHECK (anggaran_status IN ('draft','koreksi','menunggu_approval','ditandatangani','rejected')) $sql$,
            v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_anggaran_nilai' AND conrelid = v_rel) THEN
        EXECUTE format(
            $sql$ ALTER TABLE %I.anggaran ADD CONSTRAINT chk_anggaran_nilai
            CHECK (anggaran_nilai IS NULL OR anggaran_nilai >= 0) $sql$,
            v_schema
        );
    END IF;

    -- Index
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_prinsip_tenant_status ON %I.prinsip (tenant_id, prinsip_status)', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_anggaran_tenant_status ON %I.anggaran (tenant_id, anggaran_status)', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_prinsip_dokumen_prinsip ON %I.prinsip_dokumen (prinsip_id)', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_anggaran_dokumen_anggaran ON %I.anggaran_dokumen (anggaran_id)', v_schema);

    -- FK usulan → prinsip/anggaran (kolom sudah ada sejak 040)
    IF to_regclass(format('%I.usulan', v_schema)) IS NOT NULL THEN
        v_rel := to_regclass(format('%I.usulan', v_schema));
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_usulan_prinsip' AND conrelid = v_rel) THEN
            EXECUTE format(
                'ALTER TABLE %I.usulan ADD CONSTRAINT fk_usulan_prinsip
                 FOREIGN KEY (prinsip_id) REFERENCES %I.prinsip (prinsip_id) ON DELETE SET NULL ON UPDATE CASCADE',
                v_schema, v_schema
            );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_usulan_anggaran' AND conrelid = v_rel) THEN
            EXECUTE format(
                'ALTER TABLE %I.usulan ADD CONSTRAINT fk_usulan_anggaran
                 FOREIGN KEY (anggaran_id) REFERENCES %I.anggaran (anggaran_id) ON DELETE SET NULL ON UPDATE CASCADE',
                v_schema, v_schema
            );
        END IF;
        EXECUTE format(
            $sql$ COMMENT ON COLUMN %I.usulan.prinsip_id IS
                'FK opsional ke prinsip; wajib diisi bila tenant_config.prinsip_enabled.' $sql$,
            v_schema
        );
        EXECUTE format(
            $sql$ COMMENT ON COLUMN %I.usulan.anggaran_id IS
                'FK opsional ke anggaran; wajib diisi bila tenant_config.anggaran_enabled.' $sql$,
            v_schema
        );
    END IF;

    RAISE NOTICE 'DDL tabel prakondisi diterapkan di schema %.', v_schema;
END $$;
