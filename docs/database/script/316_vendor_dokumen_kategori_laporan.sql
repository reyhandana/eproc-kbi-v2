-- =============================================================================
-- 316 — Kategori dokumen laporan: pajak & keuangan
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Memperluas chk_vendor_dokumen_kategori: nib|izin|akta|pajak|keuangan
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/316_vendor_dokumen_kategori_laporan.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.vendor_dokumen', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.vendor_dokumen tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        ALTER TABLE %I.vendor_dokumen DROP CONSTRAINT IF EXISTS chk_vendor_dokumen_kategori
    $sql$, v_schema);

    EXECUTE format($sql$
        ALTER TABLE %I.vendor_dokumen
        ADD CONSTRAINT chk_vendor_dokumen_kategori
        CHECK (vendor_dokumen_kategori IN ('nib', 'izin', 'akta', 'pajak', 'keuangan'))
    $sql$, v_schema);
END $$;
