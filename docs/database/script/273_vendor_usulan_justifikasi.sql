-- =============================================================================
-- 273 — Kolom justifikasi usulan unit pada vendor
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 272 (vendor_sumber / vendor-usulan)
-- Idempoten. Eksekusi:
--   ./script/run-pg-sql.sh docs/database/script/273_vendor_usulan_justifikasi.sql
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

    EXECUTE format($sql$
        ALTER TABLE %I.vendor
            ADD COLUMN IF NOT EXISTS vendor_usulan_justifikasi TEXT NULL
    $sql$, v_schema);

    EXECUTE format($sql$
        COMMENT ON COLUMN %I.vendor.vendor_usulan_justifikasi IS
            'Alasan/justifikasi unit mengusulkan penyedia (isian usulan).'
    $sql$, v_schema);

    RAISE NOTICE '273: vendor_usulan_justifikasi di schema %.', v_schema;
END $$;
