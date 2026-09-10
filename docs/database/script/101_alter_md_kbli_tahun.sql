-- =============================================================================
-- 101 — Versioning KBLI: kolom kbli_tahun + unique per edisi
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 076 (md_kbli)
--
-- KBLI adalah katalog ber-edisi. Unique lama (tenant_id, kbli_kode) diganti
-- menjadi (tenant_id, kbli_tahun, kbli_kode) agar kode yang sama bisa hidup
-- di tahun edisi berbeda.
--
-- Default 2023 = edisi yang dipakai aplikasi saat ini (sumber klasifikasi
-- KBLI 2020 / Perban BPS No. 2/2020). Seed baris: skrip 102.
--
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.md_kbli', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_kbli tidak ditemukan. Jalankan 076 terlebih dahulu.', v_schema;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'md_kbli'
          AND column_name = 'kbli_tahun'
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_kbli ADD COLUMN kbli_tahun INTEGER NOT NULL DEFAULT 2023',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_namespace n ON n.oid = c.connamespace
        WHERE n.nspname = v_schema
          AND c.conname = 'chk_kbli_tahun'
          AND c.conrelid = format('%I.md_kbli', v_schema)::regclass
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_kbli ADD CONSTRAINT chk_kbli_tahun CHECK (kbli_tahun BETWEEN 1990 AND 2100)',
            v_schema
        );
    END IF;

    EXECUTE format('DROP INDEX IF EXISTS %I.uk_kbli_tenant_kode', v_schema);

    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_kbli_tenant_tahun_kode
            ON %I.md_kbli (tenant_id, kbli_tahun, kbli_kode) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_kbli_tenant_tahun
            ON %I.md_kbli (tenant_id, kbli_tahun) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.md_kbli.kbli_tahun IS
            'Tahun edisi katalog KBLI (versioning). 2023 = katalog KBLI 2020 yang dipakai aplikasi.' $sql$,
        v_schema
    );

    RAISE NOTICE 'md_kbli.kbli_tahun + unique (tenant, tahun, kode) siap di schema %.', v_schema;
END $$;
