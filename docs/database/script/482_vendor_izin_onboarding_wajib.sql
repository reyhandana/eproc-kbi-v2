-- =============================================================================
-- 482 — Izin usaha menjadi kelengkapan wajib (minimal satu)
--
-- Schema: DB_PG_SCHEMA (apps/api/.env) = eproc. Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/482_vendor_izin_onboarding_wajib.sql
--
-- Target: 127.0.0.1:5432 / integra_app / schema eproc
-- IZIN: is_onboarding_required = true, tetap berulang dan perlu tinjauan.
-- Penambahan izin yang belum disetujui ditahan di mesin kelengkapan, bukan di flag ini.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        UPDATE %1$I.vendor_requirement_type
           SET is_onboarding_required = true,
               is_counted = true,
               perlu_review = true,
               is_repeatable = true,
               updated_at = now()
         WHERE kode = 'IZIN'
    $sql$, v_schema);
END $$;
