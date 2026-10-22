-- =============================================================================
-- 218 — proc_req_dokumen.akses: tingkat berbagi dokumen (lebih fleksibel dari publik)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Nilai:
--   internal  — Internal Pengadaan
--   unit      — Dibagikan ke Unit Pengusul
--   vendor    — Dibagikan Vendor
--   publish   — Dipublish
-- Kolom `publik` tetap ada (sinkron: vendor/publish = true).
--
-- Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/218_alter_proc_req_dokumen_akses.sql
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

    IF to_regclass(format('%I.proc_req_dokumen', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.proc_req_dokumen tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        'ALTER TABLE %I.proc_req_dokumen ADD COLUMN IF NOT EXISTS akses varchar(32) NOT NULL DEFAULT %L',
        v_schema, 'internal'
    );

    -- Migrasi dari flag publik lama: true → publish, false tetap internal (default).
    EXECUTE format(
        $sql$
        UPDATE %I.proc_req_dokumen
           SET akses = 'publish'
         WHERE publik = true AND akses = 'internal'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.proc_req_dokumen.akses IS
          'Tingkat berbagi: internal | unit | vendor | publish' $sql$,
        v_schema
    );

    RAISE NOTICE '218: proc_req_dokumen.akses siap (schema %).', v_schema;
END $$;
