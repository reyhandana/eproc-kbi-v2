-- 197 — Kolom prioritas & tanggal dibutuhkan pada request (form Informasi Request)
-- Schema: DB_PG_SCHEMA di apps/api/.env (default eproc)
-- Eksekusi: ./script/run-pg-sql.sh docs/database/script/197_alter_request_prioritas_tanggal_dibutuhkan.sql

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.request tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        'ALTER TABLE %I.request ADD COLUMN IF NOT EXISTS request_prioritas varchar(64) NULL',
        v_schema
    );
    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.request.request_prioritas IS
          'Prioritas permintaan: Normal | Mendesak | Sangat Mendesak (opsional).'
        $sql$,
        v_schema
    );

    EXECUTE format(
        'ALTER TABLE %I.request ADD COLUMN IF NOT EXISTS request_tanggal_dibutuhkan date NULL',
        v_schema
    );
    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.request.request_tanggal_dibutuhkan IS
          'Tanggal barang/jasa dibutuhkan oleh unit pemohon.'
        $sql$,
        v_schema
    );

    RAISE NOTICE '197: request_prioritas + request_tanggal_dibutuhkan siap (schema %).', v_schema;
END $$;
