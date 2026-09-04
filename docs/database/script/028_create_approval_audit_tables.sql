-- =============================================================================
-- 028 — DDL domain: tabel approval engine & audit log (Plan 01 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Produces: approval_matrix, approval_level, approval_instance, approval_tugas,
--           approval_tautan_publik, approval_delegasi, audit_log (Tech Spec §6.1)
--
-- Prasyarat: schema + tabel fw_users dari snapshot framework
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint sebelum ADD
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    -- ── approval_matrix ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.approval_matrix (
            approval_matrix_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                   UUID NOT NULL,
            approval_matrix_tipe_dokumen VARCHAR(100) NOT NULL,
            approval_matrix_kondisi     JSONB NULL,
            created_by                  VARCHAR(50) NULL,
            updated_by                  VARCHAR(50) NULL,
            approved_by                 VARCHAR(50) NULL,
            created_at                  TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                  TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'pk_approval_matrix'
          AND conrelid = to_regclass(format('%I.approval_matrix', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_matrix
                ADD CONSTRAINT pk_approval_matrix PRIMARY KEY (approval_matrix_id)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_matrix_created_by'
          AND conrelid = to_regclass(format('%I.approval_matrix', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_matrix
                ADD CONSTRAINT fk_approval_matrix_created_by
                FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_matrix_updated_by'
          AND conrelid = to_regclass(format('%I.approval_matrix', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_matrix
                ADD CONSTRAINT fk_approval_matrix_updated_by
                FOREIGN KEY (updated_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_matrix_approved_by'
          AND conrelid = to_regclass(format('%I.approval_matrix', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_matrix
                ADD CONSTRAINT fk_approval_matrix_approved_by
                FOREIGN KEY (approved_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_approval_matrix_tenant_tipe
            ON %I.approval_matrix (tenant_id, approval_matrix_tipe_dokumen)
        $sql$,
        v_schema
    );

    -- ── approval_level ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.approval_level (
            approval_level_id           UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                   UUID NOT NULL,
            approval_matrix_id          UUID NOT NULL,
            approval_level_urutan       INTEGER NOT NULL,
            approval_level_tipe         VARCHAR(100) NOT NULL,
            approval_level_referensi    VARCHAR(255) NOT NULL,
            created_by                  VARCHAR(50) NULL,
            updated_by                  VARCHAR(50) NULL,
            approved_by                 VARCHAR(50) NULL,
            created_at                  TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                  TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'pk_approval_level'
          AND conrelid = to_regclass(format('%I.approval_level', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_level
                ADD CONSTRAINT pk_approval_level PRIMARY KEY (approval_level_id)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_level_matrix'
          AND conrelid = to_regclass(format('%I.approval_level', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_level
                ADD CONSTRAINT fk_approval_level_matrix
                FOREIGN KEY (approval_matrix_id)
                REFERENCES %I.approval_matrix (approval_matrix_id)
                ON DELETE CASCADE
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_level_created_by'
          AND conrelid = to_regclass(format('%I.approval_level', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_level
                ADD CONSTRAINT fk_approval_level_created_by
                FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_level_updated_by'
          AND conrelid = to_regclass(format('%I.approval_level', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_level
                ADD CONSTRAINT fk_approval_level_updated_by
                FOREIGN KEY (updated_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_level_approved_by'
          AND conrelid = to_regclass(format('%I.approval_level', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_level
                ADD CONSTRAINT fk_approval_level_approved_by
                FOREIGN KEY (approved_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_approval_level_matrix_urutan
            ON %I.approval_level (approval_matrix_id, approval_level_urutan)
        $sql$,
        v_schema
    );

    -- ── approval_instance ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.approval_instance (
            approval_instance_id              UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                         UUID NOT NULL,
            approval_instance_tipe_dokumen    VARCHAR(100) NOT NULL,
            approval_instance_dokumen_id      UUID NOT NULL,
            approval_instance_snapshot        JSONB NOT NULL DEFAULT '{}'::jsonb,
            approval_instance_status          VARCHAR(50) NOT NULL DEFAULT 'menunggu',
            created_by                        VARCHAR(50) NULL,
            updated_by                        VARCHAR(50) NULL,
            approved_by                       VARCHAR(50) NULL,
            created_at                        TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                        TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'pk_approval_instance'
          AND conrelid = to_regclass(format('%I.approval_instance', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_instance
                ADD CONSTRAINT pk_approval_instance PRIMARY KEY (approval_instance_id)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_instance_created_by'
          AND conrelid = to_regclass(format('%I.approval_instance', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_instance
                ADD CONSTRAINT fk_approval_instance_created_by
                FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_instance_updated_by'
          AND conrelid = to_regclass(format('%I.approval_instance', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_instance
                ADD CONSTRAINT fk_approval_instance_updated_by
                FOREIGN KEY (updated_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_instance_approved_by'
          AND conrelid = to_regclass(format('%I.approval_instance', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_instance
                ADD CONSTRAINT fk_approval_instance_approved_by
                FOREIGN KEY (approved_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_approval_instance_tenant_dokumen
            ON %I.approval_instance (
                tenant_id,
                approval_instance_tipe_dokumen,
                approval_instance_dokumen_id
            )
        $sql$,
        v_schema
    );

    -- Satu instance non-terminal per dokumen (menunggu/draft); terminal = disetujui|ditolak|dikembalikan
    EXECUTE format(
        $sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uk_approval_instance_active_dokumen
            ON %I.approval_instance (
                tenant_id,
                approval_instance_tipe_dokumen,
                approval_instance_dokumen_id
            )
            WHERE approval_instance_status NOT IN ('disetujui', 'ditolak', 'dikembalikan')
        $sql$,
        v_schema
    );

    -- ── approval_tugas ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.approval_tugas (
            approval_tugas_id         UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                   UUID NOT NULL,
            approval_instance_id        UUID NOT NULL,
            approval_tugas_urutan       INTEGER NOT NULL,
            approval_tugas_user_id      VARCHAR(50) NOT NULL,
            approval_tugas_status       VARCHAR(50) NOT NULL DEFAULT 'menunggu',
            approval_tugas_catatan      TEXT NULL,
            approval_tugas_kanal        VARCHAR(20) NOT NULL DEFAULT 'in_app',
            created_by                  VARCHAR(50) NULL,
            updated_by                  VARCHAR(50) NULL,
            approved_by                 VARCHAR(50) NULL,
            created_at                  TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                  TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT chk_approval_tugas_kanal
                CHECK (approval_tugas_kanal IN ('in_app', 'public_otp'))
        )
        $sql$,
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'pk_approval_tugas'
          AND conrelid = to_regclass(format('%I.approval_tugas', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_tugas
                ADD CONSTRAINT pk_approval_tugas PRIMARY KEY (approval_tugas_id)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_tugas_instance'
          AND conrelid = to_regclass(format('%I.approval_tugas', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_tugas
                ADD CONSTRAINT fk_approval_tugas_instance
                FOREIGN KEY (approval_instance_id)
                REFERENCES %I.approval_instance (approval_instance_id)
                ON DELETE CASCADE
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_tugas_user'
          AND conrelid = to_regclass(format('%I.approval_tugas', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_tugas
                ADD CONSTRAINT fk_approval_tugas_user
                FOREIGN KEY (approval_tugas_user_id)
                REFERENCES %I.fw_users (user_id)
                ON DELETE CASCADE
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_tugas_created_by'
          AND conrelid = to_regclass(format('%I.approval_tugas', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_tugas
                ADD CONSTRAINT fk_approval_tugas_created_by
                FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_tugas_updated_by'
          AND conrelid = to_regclass(format('%I.approval_tugas', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_tugas
                ADD CONSTRAINT fk_approval_tugas_updated_by
                FOREIGN KEY (updated_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_tugas_approved_by'
          AND conrelid = to_regclass(format('%I.approval_tugas', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_tugas
                ADD CONSTRAINT fk_approval_tugas_approved_by
                FOREIGN KEY (approved_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_approval_tugas_instance_urutan
            ON %I.approval_tugas (approval_instance_id, approval_tugas_urutan)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_approval_tugas_user_status
            ON %I.approval_tugas (tenant_id, approval_tugas_user_id, approval_tugas_status)
        $sql$,
        v_schema
    );

    -- ── approval_tautan_publik ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.approval_tautan_publik (
            approval_tautan_publik_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                       UUID NOT NULL,
            approval_tugas_id               UUID NOT NULL,
            approval_tautan_token           VARCHAR(128) NOT NULL,
            approval_tautan_otp_hash        VARCHAR(255) NOT NULL,
            approval_tautan_kadaluarsa_pada TIMESTAMPTZ NOT NULL,
            created_by                      VARCHAR(50) NULL,
            updated_by                      VARCHAR(50) NULL,
            approved_by                     VARCHAR(50) NULL,
            created_at                      TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                      TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'pk_approval_tautan_publik'
          AND conrelid = to_regclass(format('%I.approval_tautan_publik', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_tautan_publik
                ADD CONSTRAINT pk_approval_tautan_publik PRIMARY KEY (approval_tautan_publik_id)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_tautan_tugas'
          AND conrelid = to_regclass(format('%I.approval_tautan_publik', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_tautan_publik
                ADD CONSTRAINT fk_approval_tautan_tugas
                FOREIGN KEY (approval_tugas_id)
                REFERENCES %I.approval_tugas (approval_tugas_id)
                ON DELETE CASCADE
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_tautan_created_by'
          AND conrelid = to_regclass(format('%I.approval_tautan_publik', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_tautan_publik
                ADD CONSTRAINT fk_approval_tautan_created_by
                FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_tautan_updated_by'
          AND conrelid = to_regclass(format('%I.approval_tautan_publik', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_tautan_publik
                ADD CONSTRAINT fk_approval_tautan_updated_by
                FOREIGN KEY (updated_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_tautan_approved_by'
          AND conrelid = to_regclass(format('%I.approval_tautan_publik', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_tautan_publik
                ADD CONSTRAINT fk_approval_tautan_approved_by
                FOREIGN KEY (approved_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uk_approval_tautan_token
            ON %I.approval_tautan_publik (approval_tautan_token)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_approval_tautan_tugas
            ON %I.approval_tautan_publik (approval_tugas_id)
        $sql$,
        v_schema
    );

    -- ── approval_delegasi ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.approval_delegasi (
            approval_delegasi_id        UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                   UUID NOT NULL,
            user_id_pendelegasi         VARCHAR(50) NOT NULL,
            user_id_delegasi            VARCHAR(50) NOT NULL,
            approval_delegasi_mulai     TIMESTAMPTZ NOT NULL,
            approval_delegasi_selesai   TIMESTAMPTZ NOT NULL,
            created_by                  VARCHAR(50) NULL,
            updated_by                  VARCHAR(50) NULL,
            approved_by                 VARCHAR(50) NULL,
            created_at                  TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                  TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'pk_approval_delegasi'
          AND conrelid = to_regclass(format('%I.approval_delegasi', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_delegasi
                ADD CONSTRAINT pk_approval_delegasi PRIMARY KEY (approval_delegasi_id)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_delegasi_pendelegasi'
          AND conrelid = to_regclass(format('%I.approval_delegasi', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_delegasi
                ADD CONSTRAINT fk_approval_delegasi_pendelegasi
                FOREIGN KEY (user_id_pendelegasi)
                REFERENCES %I.fw_users (user_id)
                ON DELETE CASCADE
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_delegasi_delegasi'
          AND conrelid = to_regclass(format('%I.approval_delegasi', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_delegasi
                ADD CONSTRAINT fk_approval_delegasi_delegasi
                FOREIGN KEY (user_id_delegasi)
                REFERENCES %I.fw_users (user_id)
                ON DELETE CASCADE
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_delegasi_created_by'
          AND conrelid = to_regclass(format('%I.approval_delegasi', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_delegasi
                ADD CONSTRAINT fk_approval_delegasi_created_by
                FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_delegasi_updated_by'
          AND conrelid = to_regclass(format('%I.approval_delegasi', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_delegasi
                ADD CONSTRAINT fk_approval_delegasi_updated_by
                FOREIGN KEY (updated_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_approval_delegasi_approved_by'
          AND conrelid = to_regclass(format('%I.approval_delegasi', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.approval_delegasi
                ADD CONSTRAINT fk_approval_delegasi_approved_by
                FOREIGN KEY (approved_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_approval_delegasi_rentang
            ON %I.approval_delegasi (
                tenant_id,
                user_id_pendelegasi,
                approval_delegasi_mulai,
                approval_delegasi_selesai
            )
        $sql$,
        v_schema
    );

    -- ── audit_log (append-only; tanpa kolom audit generik §6.2) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.audit_log (
            audit_log_id            UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            audit_log_tipe_entitas  VARCHAR(100) NOT NULL,
            audit_log_id_entitas    UUID NOT NULL,
            audit_log_aksi          VARCHAR(50) NOT NULL,
            audit_log_aktor_user_id VARCHAR(50) NULL,
            audit_log_sebelum       JSONB NULL,
            audit_log_sesudah       JSONB NULL,
            audit_log_waktu         TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'pk_audit_log'
          AND conrelid = to_regclass(format('%I.audit_log', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.audit_log
                ADD CONSTRAINT pk_audit_log PRIMARY KEY (audit_log_id)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_audit_log_aktor'
          AND conrelid = to_regclass(format('%I.audit_log', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.audit_log
                ADD CONSTRAINT fk_audit_log_aktor
                FOREIGN KEY (audit_log_aktor_user_id)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_audit_log_tenant_entitas
            ON %I.audit_log (tenant_id, audit_log_tipe_entitas, audit_log_id_entitas)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_audit_log_waktu
            ON %I.audit_log (tenant_id, audit_log_waktu DESC)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        COMMENT ON TABLE %I.audit_log IS
            'Jejak audit domain append-only; ditulis helper eprocAudit (Plan 01)'
        $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL approval/audit diterapkan di schema %.', v_schema;
END $$;
