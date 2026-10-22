-- =============================================================================
-- 242 — Status pengiriman email pada tender_undangan
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 045 (tender_undangan)
-- Kolom    : tender_undangan_email_status | _pada | _error
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/242_tender_undangan_email_status.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel regclass;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    v_rel := to_regclass(format('%I.tender_undangan', v_schema));
    IF v_rel IS NULL THEN
        RAISE EXCEPTION 'Tabel %.tender_undangan tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        ALTER TABLE %I.tender_undangan
            ADD COLUMN IF NOT EXISTS tender_undangan_email_status varchar(20) NOT NULL DEFAULT 'belum',
            ADD COLUMN IF NOT EXISTS tender_undangan_email_pada timestamptz NULL,
            ADD COLUMN IF NOT EXISTS tender_undangan_email_error text NULL
    $sql$, v_schema);

    -- Constraint status (abaikan bila sudah ada)
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_tender_undangan_email_status'
          AND conrelid = v_rel
    ) THEN
        EXECUTE format($sql$
            ALTER TABLE %I.tender_undangan
                ADD CONSTRAINT chk_tender_undangan_email_status
                CHECK (tender_undangan_email_status IN ('belum', 'terkirim', 'gagal'))
        $sql$, v_schema);
    END IF;

    -- Baris lama yang sudah punya diundang_pada → anggap tercatat (bukan SMTP)
    EXECUTE format($sql$
        UPDATE %I.tender_undangan
        SET tender_undangan_email_status = 'terkirim',
            tender_undangan_email_pada = COALESCE(tender_undangan_email_pada, tender_undangan_diundang_pada)
        WHERE tender_undangan_diundang_pada IS NOT NULL
          AND tender_undangan_email_status = 'belum'
    $sql$, v_schema);

    RAISE NOTICE '242: kolom email status tender_undangan siap (schema %).', v_schema;
END $$;
