-- =============================================================================
-- 090 — DDL struktur organisasi (instansi, unit kerja, jabatan, pejabat)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: instansi, instansi_level, organisasi_level, organisasi,
--           jabatan, user_jabatan, user_instansi
--
-- Prasyarat: schema + tabel fw_users dari snapshot framework
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint sebelum ADD
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_rel oid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    -- ── instansi ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.instansi (
            instansi_id         UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id           UUID NOT NULL,
            instansi_kode       VARCHAR(30) NOT NULL,
            instansi_nama       VARCHAR(400) NOT NULL,
            instansi_singkat    VARCHAR(100) NULL,
            instansi_alamat     TEXT NULL,
            level_instansi_id   UUID NULL,
            parent_id           UUID NULL,
            created_by          VARCHAR(50) NULL,
            updated_by          VARCHAR(50) NULL,
            created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── instansi_level ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.instansi_level (
            instansi_level_id    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            instansi_id          UUID NOT NULL,
            instansi_level_nama        VARCHAR(255) NOT NULL,
            instansi_level_keterangan  VARCHAR(255) NULL,
            instansi_level_sort        INTEGER NOT NULL DEFAULT 1,
            created_by           VARCHAR(50) NULL,
            updated_by           VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── organisasi_level ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.organisasi_level (
            organisasi_level_id      UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                UUID NOT NULL,
            instansi_level_id        UUID NOT NULL,
            organisasi_level_nama    VARCHAR(50) NOT NULL,
            organisasi_level_jabatan VARCHAR(200) NULL,
            organisasi_level_sort    INTEGER NOT NULL DEFAULT 1,
            created_by               VARCHAR(50) NULL,
            updated_by               VARCHAR(50) NULL,
            created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── organisasi (unit kerja) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.organisasi (
            organisasi_id           UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            instansi_id             UUID NOT NULL,
            instansi_level_id       UUID NULL,
            parent_id               UUID NULL,
            organisasi_kode         VARCHAR(100) NOT NULL,
            organisasi_nama         VARCHAR(255) NOT NULL,
            organisasi_nama_singkat VARCHAR(255) NULL,
            level_sort              INTEGER NULL,
            active                  INTEGER NOT NULL DEFAULT 1,
            created_by              VARCHAR(50) NULL,
            updated_by              VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── jabatan ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.jabatan (
            jabatan_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id        UUID NOT NULL,
            instansi_id      UUID NOT NULL,
            organisasi_id    UUID NOT NULL,
            organisasi_kode  VARCHAR(100) NULL,
            jabatan_kode     VARCHAR(100) NOT NULL,
            jabatan_nama     TEXT NOT NULL,
            jabatan_singkat  TEXT NULL,
            status_kepala    INTEGER NOT NULL DEFAULT 0,
            level_sort       INTEGER NULL,
            active           INTEGER NOT NULL DEFAULT 1,
            created_by       VARCHAR(50) NULL,
            updated_by       VARCHAR(50) NULL,
            created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── user_jabatan ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.user_jabatan (
            user_jabatan_id  UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id        UUID NOT NULL,
            user_id          VARCHAR(50) NOT NULL,
            instansi_id      UUID NULL,
            organisasi_id    UUID NOT NULL,
            jabatan_id       UUID NOT NULL,
            waktu_mulai      DATE NOT NULL DEFAULT CURRENT_DATE,
            waktu_selesai    DATE NULL,
            active           INTEGER NOT NULL DEFAULT 1,
            is_primary       INTEGER NOT NULL DEFAULT 0,
            jabatan_nama     VARCHAR(255) NULL,
            jabatan_kode     VARCHAR(100) NULL,
            organisasi_nama  VARCHAR(255) NULL,
            organisasi_kode  VARCHAR(100) NULL,
            created_by       VARCHAR(50) NULL,
            updated_by       VARCHAR(50) NULL,
            created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── user_instansi ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.user_instansi (
            user_id      VARCHAR(50) NOT NULL,
            instansi_id  UUID NOT NULL,
            tenant_id    UUID NOT NULL,
            created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── PK ──
    v_rel := to_regclass(format('%I.instansi', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_instansi' AND conrelid = v_rel
    ) THEN
        EXECUTE format('ALTER TABLE %I.instansi ADD CONSTRAINT pk_instansi PRIMARY KEY (instansi_id)', v_schema);
    END IF;

    v_rel := to_regclass(format('%I.instansi_level', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_instansi_level' AND conrelid = v_rel
    ) THEN
        EXECUTE format('ALTER TABLE %I.instansi_level ADD CONSTRAINT pk_instansi_level PRIMARY KEY (instansi_level_id)', v_schema);
    END IF;

    v_rel := to_regclass(format('%I.organisasi_level', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_organisasi_level' AND conrelid = v_rel
    ) THEN
        EXECUTE format('ALTER TABLE %I.organisasi_level ADD CONSTRAINT pk_organisasi_level PRIMARY KEY (organisasi_level_id)', v_schema);
    END IF;

    v_rel := to_regclass(format('%I.organisasi', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_organisasi' AND conrelid = v_rel
    ) THEN
        EXECUTE format('ALTER TABLE %I.organisasi ADD CONSTRAINT pk_organisasi PRIMARY KEY (organisasi_id)', v_schema);
    END IF;

    v_rel := to_regclass(format('%I.jabatan', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_jabatan' AND conrelid = v_rel
    ) THEN
        EXECUTE format('ALTER TABLE %I.jabatan ADD CONSTRAINT pk_jabatan PRIMARY KEY (jabatan_id)', v_schema);
    END IF;

    v_rel := to_regclass(format('%I.user_jabatan', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_user_jabatan' AND conrelid = v_rel
    ) THEN
        EXECUTE format('ALTER TABLE %I.user_jabatan ADD CONSTRAINT pk_user_jabatan PRIMARY KEY (user_jabatan_id)', v_schema);
    END IF;

    v_rel := to_regclass(format('%I.user_instansi', v_schema));
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_user_instansi' AND conrelid = v_rel
    ) THEN
        EXECUTE format('ALTER TABLE %I.user_instansi ADD CONSTRAINT pk_user_instansi PRIMARY KEY (user_id, instansi_id)', v_schema);
    END IF;

    -- ── UNIQUE ──
    v_rel := to_regclass(format('%I.instansi', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_instansi_tenant_kode' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.instansi ADD CONSTRAINT uq_instansi_tenant_kode UNIQUE (tenant_id, instansi_kode)', v_schema);
    END IF;

    v_rel := to_regclass(format('%I.organisasi', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_organisasi_instansi_kode' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.organisasi ADD CONSTRAINT uq_organisasi_instansi_kode UNIQUE (instansi_id, organisasi_kode)', v_schema);
    END IF;

    v_rel := to_regclass(format('%I.jabatan', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_jabatan_instansi_kode' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.jabatan ADD CONSTRAINT uq_jabatan_instansi_kode UNIQUE (instansi_id, jabatan_kode)', v_schema);
    END IF;

    v_rel := to_regclass(format('%I.organisasi_level', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_organisasi_level_sort' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.organisasi_level ADD CONSTRAINT uq_organisasi_level_sort UNIQUE (instansi_level_id, organisasi_level_sort)',
            v_schema
        );
    END IF;

    -- ── FK ──
    v_rel := to_regclass(format('%I.instansi', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_instansi_parent' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.instansi ADD CONSTRAINT fk_instansi_parent FOREIGN KEY (parent_id) REFERENCES %I.instansi (instansi_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_instansi_created_by' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.instansi ADD CONSTRAINT fk_instansi_created_by FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_instansi_updated_by' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.instansi ADD CONSTRAINT fk_instansi_updated_by FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.instansi_level', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_instansi_level_instansi' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.instansi_level ADD CONSTRAINT fk_instansi_level_instansi FOREIGN KEY (instansi_id) REFERENCES %I.instansi (instansi_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;

    -- instansi.level_instansi_id → instansi_level (setelah kedua tabel ada)
    v_rel := to_regclass(format('%I.instansi', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_instansi_level_instansi_id' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.instansi ADD CONSTRAINT fk_instansi_level_instansi_id FOREIGN KEY (level_instansi_id) REFERENCES %I.instansi_level (instansi_level_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.organisasi_level', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_organisasi_level_instansi_level' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.organisasi_level ADD CONSTRAINT fk_organisasi_level_instansi_level FOREIGN KEY (instansi_level_id) REFERENCES %I.instansi_level (instansi_level_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.organisasi', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_organisasi_instansi' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.organisasi ADD CONSTRAINT fk_organisasi_instansi FOREIGN KEY (instansi_id) REFERENCES %I.instansi (instansi_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_organisasi_parent' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.organisasi ADD CONSTRAINT fk_organisasi_parent FOREIGN KEY (parent_id) REFERENCES %I.organisasi (organisasi_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.jabatan', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_jabatan_organisasi' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.jabatan ADD CONSTRAINT fk_jabatan_organisasi FOREIGN KEY (organisasi_id) REFERENCES %I.organisasi (organisasi_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_jabatan_instansi' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.jabatan ADD CONSTRAINT fk_jabatan_instansi FOREIGN KEY (instansi_id) REFERENCES %I.instansi (instansi_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.user_jabatan', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_jabatan_user' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.user_jabatan ADD CONSTRAINT fk_user_jabatan_user FOREIGN KEY (user_id) REFERENCES %I.fw_users (user_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_jabatan_jabatan' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.user_jabatan ADD CONSTRAINT fk_user_jabatan_jabatan FOREIGN KEY (jabatan_id) REFERENCES %I.jabatan (jabatan_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_jabatan_organisasi' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.user_jabatan ADD CONSTRAINT fk_user_jabatan_organisasi FOREIGN KEY (organisasi_id) REFERENCES %I.organisasi (organisasi_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;

    v_rel := to_regclass(format('%I.user_instansi', v_schema));
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_instansi_user' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.user_instansi ADD CONSTRAINT fk_user_instansi_user FOREIGN KEY (user_id) REFERENCES %I.fw_users (user_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_instansi_instansi' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.user_instansi ADD CONSTRAINT fk_user_instansi_instansi FOREIGN KEY (instansi_id) REFERENCES %I.instansi (instansi_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;

    -- ── INDEX ──
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_instansi_tenant ON %I.instansi (tenant_id)', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_organisasi_tenant_instansi ON %I.organisasi (tenant_id, instansi_id)', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_jabatan_organisasi ON %I.jabatan (organisasi_id)', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_user_jabatan_user_active ON %I.user_jabatan (user_id, active, is_primary)', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_user_instansi_instansi ON %I.user_instansi (instansi_id)', v_schema);

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.organisasi IS 'Unit kerja (tree); bukan tabel unit_kerja terpisah.' $sql$,
        v_schema
    );

    RAISE NOTICE 'Tabel struktur organisasi dibuat/dicek di schema %.', v_schema;
END $$;
