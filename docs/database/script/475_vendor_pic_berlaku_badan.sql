-- =============================================================================
-- 475 — PIC kelengkapan hanya untuk badan usaha
--
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   bash ./script/run-pg-sql.sh docs/database/script/475_vendor_pic_berlaku_badan.sql
--
-- Perorangan tidak punya PIC. Master kelengkapan mengikuti aturan itu.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM information_schema.columns
         WHERE table_schema = v_schema
           AND table_name = 'vendor_requirement_type'
           AND column_name = 'berlaku_tipe'
    ) THEN
        RAISE NOTICE '475: kolom berlaku_tipe belum ada, lewati.';
        RETURN;
    END IF;

    EXECUTE format($sql$
        UPDATE %1$I.vendor_requirement_type
           SET berlaku_tipe = 'badan',
               updated_at = now()
         WHERE kode = 'PIC'
           AND berlaku_tipe IS DISTINCT FROM 'badan'
    $sql$, v_schema);

    RAISE NOTICE '475: PIC berlaku untuk badan usaha.';
END $$;
