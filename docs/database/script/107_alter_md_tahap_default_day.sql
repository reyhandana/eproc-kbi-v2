-- =============================================================================
-- 107 — md_tahap.default_day: patokan durasi tahap (hari) untuk SLA
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 076 (md_tahap) atau 030+rename
--
-- Nilai NULL = belum ditetapkan. Bila diisi, harus bilangan bulat >= 0.
--
-- Eksekusi manual user — jangan dijalankan oleh agent
--   ./script/run-pg-sql.sh docs/database/script/107_alter_md_tahap_default_day.sql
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

    IF to_regclass(format('%I.md_tahap', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_tahap tidak ditemukan. Jalankan 076 terlebih dahulu.', v_schema;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'md_tahap'
          AND column_name = 'default_day'
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_tahap ADD COLUMN default_day INTEGER NULL',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_namespace n ON n.oid = c.connamespace
        WHERE n.nspname = v_schema
          AND c.conname = 'chk_md_tahap_default_day'
    ) THEN
        EXECUTE format(
            $sql$ ALTER TABLE %I.md_tahap
                ADD CONSTRAINT chk_md_tahap_default_day
                CHECK (default_day IS NULL OR default_day >= 0) $sql$,
            v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.md_tahap.default_day IS
            'Patokan lama pelaksanaan tahap (hari) — acuan SLA; NULL = belum ditetapkan' $sql$,
        v_schema
    );

    RAISE NOTICE '107: md_tahap.default_day siap di schema %.', v_schema;
END $$;
