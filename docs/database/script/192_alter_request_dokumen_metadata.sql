-- 192 — Metadata dokumen PR (nomor, tanggal, publik)
-- Schema: DB_PG_SCHEMA di apps/api/.env (default eproc)

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF to_regclass(format('%I.request_dokumen', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.request_dokumen tidak ditemukan.', v_schema;
    END IF;
    EXECUTE format(
        'ALTER TABLE %I.request_dokumen ADD COLUMN IF NOT EXISTS request_dokumen_nomor VARCHAR(128) NULL',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.request_dokumen ADD COLUMN IF NOT EXISTS request_dokumen_tanggal DATE NULL',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.request_dokumen ADD COLUMN IF NOT EXISTS request_dokumen_publik BOOLEAN NOT NULL DEFAULT false',
        v_schema
    );
    RAISE NOTICE '192: request_dokumen metadata siap (schema %).', v_schema;
END $$;
