-- 191 — Kolom tanggal target pengadaan di request_detail
-- Schema: DB_PG_SCHEMA di apps/api/.env (default eproc)
-- Eksekusi: node script/run-sql-once.mjs docs/database/script/191_alter_request_detail_jadwal_pengadaan.sql

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF to_regclass(format('%I.request_detail', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.request_detail tidak ditemukan.', v_schema;
    END IF;
    EXECUTE format(
        'ALTER TABLE %I.request_detail ADD COLUMN IF NOT EXISTS request_tgl_mulai_pengadaan DATE NULL',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.request_detail ADD COLUMN IF NOT EXISTS request_tgl_selesai_pengadaan DATE NULL',
        v_schema
    );
    RAISE NOTICE '191: request_detail jadwal pengadaan siap (schema %).', v_schema;
END $$;
