-- =============================================================================
-- 103 — DDL katalog jenis dokumen + flag pemakaian (required per flag)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: schema + fw_users
--
-- md_jenis_dokumen       : kode + nama + keterangan, diisolasi instansi_id
-- md_jenis_dokumen_flag  : one-to-many; kode flag (kelengkapan / persyaratan / proses)
--                          + jenis_dokumen_required mengikuti flag
--
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint
-- Eksekusi manual user — jangan dijalankan oleh agent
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
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.md_jenis_dokumen (
            jenis_dokumen_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            instansi_id               UUID NOT NULL,
            jenis_dokumen_nama        VARCHAR(255) NOT NULL,
            jenis_dokumen_keterangan  VARCHAR(512) NULL,
            created_by                VARCHAR(50) NULL,
            updated_by                VARCHAR(50) NULL,
            created_at                TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.md_jenis_dokumen_flag (
            jenis_dokumen_flag_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            instansi_id               UUID NOT NULL,
            jenis_dokumen_id          UUID NOT NULL,
            jenis_dokumen_flag        VARCHAR(64) NOT NULL,
            jenis_dokumen_required    BOOLEAN NOT NULL DEFAULT false,
            created_by                VARCHAR(50) NULL,
            updated_by                VARCHAR(50) NULL,
            created_at                TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    v_rel := to_regclass(format('%I.md_jenis_dokumen', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_md_jenis_dokumen' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_dokumen ADD CONSTRAINT pk_md_jenis_dokumen PRIMARY KEY (jenis_dokumen_id)',
            v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.md_jenis_dokumen_flag', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_md_jenis_dokumen_flag' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_dokumen_flag ADD CONSTRAINT pk_md_jenis_dokumen_flag PRIMARY KEY (jenis_dokumen_flag_id)',
            v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.md_jenis_dokumen', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uk_md_jenis_dokumen_tenant_nama' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_dokumen ADD CONSTRAINT uk_md_jenis_dokumen_tenant_nama UNIQUE (instansi_id, jenis_dokumen_nama)',
            v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.md_jenis_dokumen_flag', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uk_md_jenis_dokumen_flag_jenis_flag' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_dokumen_flag ADD CONSTRAINT uk_md_jenis_dokumen_flag_jenis_flag UNIQUE (jenis_dokumen_id, jenis_dokumen_flag)',
            v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.md_jenis_dokumen_flag', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_jenis_dokumen_flag_jenis' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_dokumen_flag ADD CONSTRAINT fk_md_jenis_dokumen_flag_jenis
             FOREIGN KEY (jenis_dokumen_id) REFERENCES %I.md_jenis_dokumen (jenis_dokumen_id) ON DELETE RESTRICT',
            v_schema, v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.md_jenis_dokumen', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_jenis_dokumen_created_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_dokumen ADD CONSTRAINT fk_md_jenis_dokumen_created_by
             FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_jenis_dokumen_updated_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_dokumen ADD CONSTRAINT fk_md_jenis_dokumen_updated_by
             FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.md_jenis_dokumen_flag', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_jenis_dokumen_flag_created_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_dokumen_flag ADD CONSTRAINT fk_md_jenis_dokumen_flag_created_by
             FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_jenis_dokumen_flag_updated_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_dokumen_flag ADD CONSTRAINT fk_md_jenis_dokumen_flag_updated_by
             FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_jenis_dokumen_tenant
            ON %I.md_jenis_dokumen (instansi_id, jenis_dokumen_nama) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_jenis_dokumen_flag_lookup
            ON %I.md_jenis_dokumen_flag (instansi_id, jenis_dokumen_flag) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.md_jenis_dokumen IS
            'Katalog jenis dokumen (kriteria) per tenant' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.md_jenis_dokumen_flag IS
            'Flag pemakaian jenis dokumen (nanti ke modul/tahap); required mengikuti flag' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.md_jenis_dokumen_flag.jenis_dokumen_flag IS
            'Kode hook (mis. registrasi). Belum FK ke md_tahap / fw_modules.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.md_jenis_dokumen_flag.jenis_dokumen_required IS
            'Wajib pada flag ini; flag lain untuk jenis yang sama boleh opsional.' $sql$,
        v_schema
    );

    RAISE NOTICE 'Tabel md_jenis_dokumen + md_jenis_dokumen_flag siap di schema %.', v_schema;
END $$;
