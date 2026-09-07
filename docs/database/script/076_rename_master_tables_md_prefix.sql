-- =============================================================================
-- 076 — Rename tabel master data eProcurement ke prefiks md_*
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Prasyarat: 030_create_eproc_master_tables.sql (11 tabel nama lama)
-- Produces : md_dokumen_metode, md_kriteria_evaluasi, md_metode_tahap,
--            md_evaluasi_metode_komponen, md_metode, md_jenis_pengadaan,
--            md_kbli, md_evaluasi_metode, md_tahap, md_evaluasi_formula,
--            md_bidding_tipe_ronde
--
-- Kolom tidak diubah. Tidak ada DROP. Idempoten: skip bila sudah md_*.
-- FK antar-tabel mengikuti rename otomatis (PostgreSQL).
-- Constraint/index lama tetap memakai nama lama (rename opsional di task lain).
--
-- Eksekusi manual user:
--   ./script/run-pg-sql.sh docs/database/script/076_rename_master_tables_md_prefix.sql
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_renamed integer := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    -- ── dokumen_metode → md_dokumen_metode ──
    IF to_regclass(format('%I.%I', v_schema, 'dokumen_metode')) IS NOT NULL
       AND to_regclass(format('%I.%I', v_schema, 'md_dokumen_metode')) IS NULL
    THEN
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, 'dokumen_metode', 'md_dokumen_metode');
        v_renamed := v_renamed + 1;
    END IF;

    -- ── kriteria_evaluasi → md_kriteria_evaluasi ──
    IF to_regclass(format('%I.%I', v_schema, 'kriteria_evaluasi')) IS NOT NULL
       AND to_regclass(format('%I.%I', v_schema, 'md_kriteria_evaluasi')) IS NULL
    THEN
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, 'kriteria_evaluasi', 'md_kriteria_evaluasi');
        v_renamed := v_renamed + 1;
    END IF;

    -- ── metode_tahap → md_metode_tahap ──
    IF to_regclass(format('%I.%I', v_schema, 'metode_tahap')) IS NOT NULL
       AND to_regclass(format('%I.%I', v_schema, 'md_metode_tahap')) IS NULL
    THEN
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, 'metode_tahap', 'md_metode_tahap');
        v_renamed := v_renamed + 1;
    END IF;

    -- ── evaluasi_metode_komponen → md_evaluasi_metode_komponen ──
    IF to_regclass(format('%I.%I', v_schema, 'evaluasi_metode_komponen')) IS NOT NULL
       AND to_regclass(format('%I.%I', v_schema, 'md_evaluasi_metode_komponen')) IS NULL
    THEN
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, 'evaluasi_metode_komponen', 'md_evaluasi_metode_komponen');
        v_renamed := v_renamed + 1;
    END IF;

    -- ── metode → md_metode ──
    IF to_regclass(format('%I.%I', v_schema, 'metode')) IS NOT NULL
       AND to_regclass(format('%I.%I', v_schema, 'md_metode')) IS NULL
    THEN
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, 'metode', 'md_metode');
        v_renamed := v_renamed + 1;
    END IF;

    -- ── jenis_pengadaan → md_jenis_pengadaan ──
    IF to_regclass(format('%I.%I', v_schema, 'jenis_pengadaan')) IS NOT NULL
       AND to_regclass(format('%I.%I', v_schema, 'md_jenis_pengadaan')) IS NULL
    THEN
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, 'jenis_pengadaan', 'md_jenis_pengadaan');
        v_renamed := v_renamed + 1;
    END IF;

    -- ── kbli → md_kbli ──
    IF to_regclass(format('%I.%I', v_schema, 'kbli')) IS NOT NULL
       AND to_regclass(format('%I.%I', v_schema, 'md_kbli')) IS NULL
    THEN
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, 'kbli', 'md_kbli');
        v_renamed := v_renamed + 1;
    END IF;

    -- ── evaluasi_metode → md_evaluasi_metode ──
    IF to_regclass(format('%I.%I', v_schema, 'evaluasi_metode')) IS NOT NULL
       AND to_regclass(format('%I.%I', v_schema, 'md_evaluasi_metode')) IS NULL
    THEN
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, 'evaluasi_metode', 'md_evaluasi_metode');
        v_renamed := v_renamed + 1;
    END IF;

    -- ── tahap → md_tahap ──
    IF to_regclass(format('%I.%I', v_schema, 'tahap')) IS NOT NULL
       AND to_regclass(format('%I.%I', v_schema, 'md_tahap')) IS NULL
    THEN
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, 'tahap', 'md_tahap');
        v_renamed := v_renamed + 1;
    END IF;

    -- ── evaluasi_formula → md_evaluasi_formula ──
    IF to_regclass(format('%I.%I', v_schema, 'evaluasi_formula')) IS NOT NULL
       AND to_regclass(format('%I.%I', v_schema, 'md_evaluasi_formula')) IS NULL
    THEN
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, 'evaluasi_formula', 'md_evaluasi_formula');
        v_renamed := v_renamed + 1;
    END IF;

    -- ── bidding_tipe_ronde → md_bidding_tipe_ronde ──
    IF to_regclass(format('%I.%I', v_schema, 'bidding_tipe_ronde')) IS NOT NULL
       AND to_regclass(format('%I.%I', v_schema, 'md_bidding_tipe_ronde')) IS NULL
    THEN
        EXECUTE format('ALTER TABLE %I.%I RENAME TO %I', v_schema, 'bidding_tipe_ronde', 'md_bidding_tipe_ronde');
        v_renamed := v_renamed + 1;
    END IF;

    RAISE NOTICE '076 rename md_*: schema=%, tabel di-rename=%/11 (idempoten — skip jika sudah md_*).', v_schema, v_renamed;
END $$;
