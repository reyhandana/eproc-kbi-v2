-- =============================================================================
-- 205 — Kolom verifikasi pengadaan pada request (modul request-inbox)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: tabel request
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/205_alter_request_reviewed_for_inbox.sql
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
    IF to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.request tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        'ALTER TABLE %I.request ADD COLUMN IF NOT EXISTS request_reviewed_at timestamptz NULL',
        v_schema
    );
    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.request.request_reviewed_at IS
          'Waktu tim pengadaan menandai PR siap dikonsolidasi (request-inbox).'
        $sql$,
        v_schema
    );

    EXECUTE format(
        'ALTER TABLE %I.request ADD COLUMN IF NOT EXISTS request_reviewed_by varchar(64) NULL',
        v_schema
    );
    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.request.request_reviewed_by IS
          'fw_users.user_id yang menandai PR siap dikonsolidasi.'
        $sql$,
        v_schema
    );

    RAISE NOTICE '205: request_reviewed_at / request_reviewed_by siap (schema %).', v_schema;
END $$;
