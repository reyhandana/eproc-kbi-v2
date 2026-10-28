-- =============================================================================
-- 117 — DDL master alur sistem (md_alur, md_alur_level, md_alur_jenis_dokumen)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090 (instansi/organisasi/jabatan), md_jenis_dokumen, fw_users
--
-- md_alur              : header alur (instansi NULL = berlaku untuk semua instansi)
-- md_alur_level        : step/timeline alur (Level / All Level / Organisasi / Jabatan / Pilihan)
-- md_alur_jenis_dokumen: jenis dokumen yang memakai alur + penanda alur default
--
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint sebelum ADD
-- Eksekusi manual user — jangan dijalankan oleh agent tanpa konfirmasi
--   ./script/run-pg-sql.sh docs/database/script/117_create_md_alur_tables.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_alur oid;
    v_level oid;
    v_jd oid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;
    IF to_regclass(format('%I.md_jenis_dokumen', v_schema)) IS NULL
       OR to_regclass(format('%I.jabatan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Prasyarat md_jenis_dokumen / struktur organisasi (090) belum ada di schema %.', v_schema;
    END IF;

    -- ── md_alur ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.md_alur (
            alur_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id        UUID NOT NULL,
            instansi_id      UUID NULL,
            alur_nama        VARCHAR(255) NOT NULL,
            alur_keterangan  TEXT NULL,
            alur_flag        JSONB NOT NULL DEFAULT '[]'::jsonb,
            alur_active      SMALLINT NOT NULL DEFAULT 1,
            alur_autofill    SMALLINT NOT NULL DEFAULT 0,
            created_by       VARCHAR(50) NULL,
            updated_by       VARCHAR(50) NULL,
            created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );
    v_alur := to_regclass(format('%I.md_alur', v_schema));

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_md_alur' AND conrelid = v_alur) THEN
        EXECUTE format('ALTER TABLE %I.md_alur ADD CONSTRAINT pk_md_alur PRIMARY KEY (alur_id)', v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_alur_active' AND conrelid = v_alur) THEN
        EXECUTE format('ALTER TABLE %I.md_alur ADD CONSTRAINT ck_md_alur_active CHECK (alur_active IN (0, 1))', v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_alur_autofill' AND conrelid = v_alur) THEN
        EXECUTE format('ALTER TABLE %I.md_alur ADD CONSTRAINT ck_md_alur_autofill CHECK (alur_autofill IN (0, 1))', v_schema);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_alur_flag_array' AND conrelid = v_alur) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur ADD CONSTRAINT ck_md_alur_flag_array CHECK (jsonb_typeof(alur_flag) = ''array'')',
            v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_instansi' AND conrelid = v_alur) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur ADD CONSTRAINT fk_md_alur_instansi
             FOREIGN KEY (instansi_id) REFERENCES %I.instansi (instansi_id) ON DELETE RESTRICT',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_created_by' AND conrelid = v_alur) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur ADD CONSTRAINT fk_md_alur_created_by
             FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_updated_by' AND conrelid = v_alur) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur ADD CONSTRAINT fk_md_alur_updated_by
             FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_alur_tenant ON %I.md_alur (tenant_id, instansi_id, alur_nama) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_alur_flag ON %I.md_alur USING gin (alur_flag) $sql$,
        v_schema
    );

    -- ── md_alur_level ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.md_alur_level (
            alur_level_id         UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id             UUID NOT NULL,
            alur_id               UUID NOT NULL,
            alur_level_sort       INTEGER NOT NULL,
            alur_level_deskripsi  VARCHAR(255) NOT NULL,
            alur_step             VARCHAR(16) NOT NULL,
            organisasi_level_id   UUID NULL,
            organisasi_id         UUID NULL,
            jabatan_id            UUID NULL,
            pilihan_flag          VARCHAR(64) NULL,
            approval              SMALLINT NOT NULL DEFAULT 0,
            edit_all              SMALLINT NOT NULL DEFAULT 0,
            tembusan              SMALLINT NOT NULL DEFAULT 0,
            sign                  SMALLINT NOT NULL DEFAULT 0,
            alur_aksi             VARCHAR(10) NOT NULL DEFAULT 'next',
            alur_keterangan       VARCHAR(100) NULL,
            alur_level_active     SMALLINT NOT NULL DEFAULT 1,
            created_by            VARCHAR(50) NULL,
            updated_by            VARCHAR(50) NULL,
            created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );
    v_level := to_regclass(format('%I.md_alur_level', v_schema));

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_md_alur_level' AND conrelid = v_level) THEN
        EXECUTE format('ALTER TABLE %I.md_alur_level ADD CONSTRAINT pk_md_alur_level PRIMARY KEY (alur_level_id)', v_schema);
    END IF;
    -- Unik urutan per alur; DEFERRABLE agar penomoran ulang dalam satu transaksi aman.
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uk_md_alur_level_sort' AND conrelid = v_level) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_level ADD CONSTRAINT uk_md_alur_level_sort
             UNIQUE (alur_id, alur_level_sort) DEFERRABLE INITIALLY DEFERRED',
            v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_alur_level_step' AND conrelid = v_level) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_level ADD CONSTRAINT ck_md_alur_level_step
             CHECK (alur_step IN (''Level'', ''All Level'', ''Organisasi'', ''Jabatan'', ''Pilihan''))',
            v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_alur_level_aksi' AND conrelid = v_level) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_level ADD CONSTRAINT ck_md_alur_level_aksi
             CHECK (alur_aksi IN (''next'', ''finish'', ''loop''))',
            v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_alur_level_flags' AND conrelid = v_level) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_level ADD CONSTRAINT ck_md_alur_level_flags
             CHECK (approval IN (0, 1) AND edit_all IN (0, 1) AND tembusan IN (0, 1)
                    AND sign IN (0, 1) AND alur_level_active IN (0, 1))',
            v_schema
        );
    END IF;
    -- Referensi wajib sesuai tipe step (Level/All Level → level, Organisasi, Jabatan, Pilihan).
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_alur_level_ref' AND conrelid = v_level) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_level ADD CONSTRAINT ck_md_alur_level_ref CHECK (
                (alur_step IN (''Level'', ''All Level'') AND organisasi_level_id IS NOT NULL AND organisasi_id IS NULL AND jabatan_id IS NULL AND pilihan_flag IS NULL)
             OR (alur_step = ''Organisasi'' AND organisasi_id IS NOT NULL AND organisasi_level_id IS NULL AND jabatan_id IS NULL AND pilihan_flag IS NULL)
             OR (alur_step = ''Jabatan'' AND jabatan_id IS NOT NULL AND organisasi_level_id IS NULL AND organisasi_id IS NULL AND pilihan_flag IS NULL)
             OR (alur_step = ''Pilihan'' AND pilihan_flag IS NOT NULL AND organisasi_level_id IS NULL AND organisasi_id IS NULL AND jabatan_id IS NULL)
            )',
            v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_level_alur' AND conrelid = v_level) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_level ADD CONSTRAINT fk_md_alur_level_alur
             FOREIGN KEY (alur_id) REFERENCES %I.md_alur (alur_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_level_org_level' AND conrelid = v_level) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_level ADD CONSTRAINT fk_md_alur_level_org_level
             FOREIGN KEY (organisasi_level_id) REFERENCES %I.organisasi_level (organisasi_level_id) ON DELETE RESTRICT',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_level_organisasi' AND conrelid = v_level) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_level ADD CONSTRAINT fk_md_alur_level_organisasi
             FOREIGN KEY (organisasi_id) REFERENCES %I.organisasi (organisasi_id) ON DELETE RESTRICT',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_level_jabatan' AND conrelid = v_level) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_level ADD CONSTRAINT fk_md_alur_level_jabatan
             FOREIGN KEY (jabatan_id) REFERENCES %I.jabatan (jabatan_id) ON DELETE RESTRICT',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_level_created_by' AND conrelid = v_level) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_level ADD CONSTRAINT fk_md_alur_level_created_by
             FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_level_updated_by' AND conrelid = v_level) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_level ADD CONSTRAINT fk_md_alur_level_updated_by
             FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_alur_level_alur ON %I.md_alur_level (tenant_id, alur_id, alur_level_sort) $sql$,
        v_schema
    );

    -- ── md_alur_jenis_dokumen ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.md_alur_jenis_dokumen (
            alur_jenis_dokumen_id  UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id              UUID NOT NULL,
            alur_id                UUID NOT NULL,
            jenis_dokumen_id       UUID NOT NULL,
            alur_flag              VARCHAR(64) NOT NULL,
            instansi_id            UUID NULL,
            as_default             BOOLEAN NOT NULL DEFAULT false,
            created_by             VARCHAR(50) NULL,
            updated_by             VARCHAR(50) NULL,
            created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );
    v_jd := to_regclass(format('%I.md_alur_jenis_dokumen', v_schema));

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_md_alur_jenis_dokumen' AND conrelid = v_jd) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_jenis_dokumen ADD CONSTRAINT pk_md_alur_jenis_dokumen PRIMARY KEY (alur_jenis_dokumen_id)',
            v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uk_md_alur_jenis_dokumen' AND conrelid = v_jd) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_jenis_dokumen ADD CONSTRAINT uk_md_alur_jenis_dokumen
             UNIQUE (alur_id, jenis_dokumen_id, alur_flag)',
            v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_jd_alur' AND conrelid = v_jd) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_jenis_dokumen ADD CONSTRAINT fk_md_alur_jd_alur
             FOREIGN KEY (alur_id) REFERENCES %I.md_alur (alur_id) ON DELETE CASCADE',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_jd_jenis_dokumen' AND conrelid = v_jd) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_jenis_dokumen ADD CONSTRAINT fk_md_alur_jd_jenis_dokumen
             FOREIGN KEY (jenis_dokumen_id) REFERENCES %I.md_jenis_dokumen (jenis_dokumen_id) ON DELETE RESTRICT',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_jd_created_by' AND conrelid = v_jd) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_jenis_dokumen ADD CONSTRAINT fk_md_alur_jd_created_by
             FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_alur_jd_updated_by' AND conrelid = v_jd) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur_jenis_dokumen ADD CONSTRAINT fk_md_alur_jd_updated_by
             FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    -- Satu alur default per (jenis dokumen, flag, instansi); instansi NULL = semua instansi.
    EXECUTE format(
        $sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uk_md_alur_jd_default
            ON %I.md_alur_jenis_dokumen (
                tenant_id,
                COALESCE(instansi_id, '00000000-0000-0000-0000-000000000000'::uuid),
                alur_flag,
                jenis_dokumen_id
            )
            WHERE as_default
        $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_alur_jd_alur ON %I.md_alur_jenis_dokumen (tenant_id, alur_id) $sql$,
        v_schema
    );

    EXECUTE format($sql$ COMMENT ON TABLE %I.md_alur IS
        'Header alur (workflow) per tenant; instansi NULL = semua instansi; alur_flag = array flag bebas' $sql$, v_schema);
    EXECUTE format($sql$ COMMENT ON TABLE %I.md_alur_level IS
        'Step alur berurutan; referensi penerima sesuai alur_step (level/organisasi/jabatan/pilihan)' $sql$, v_schema);
    EXECUTE format($sql$ COMMENT ON TABLE %I.md_alur_jenis_dokumen IS
        'Jenis dokumen yang memakai alur, dengan penanda alur default per flag dan instansi' $sql$, v_schema);

    RAISE NOTICE '117: md_alur, md_alur_level, md_alur_jenis_dokumen siap di schema %.', v_schema;
END $$;
