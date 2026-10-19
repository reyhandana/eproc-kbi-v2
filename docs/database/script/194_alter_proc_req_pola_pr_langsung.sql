-- 194 — Ganti pola rup_langsung → pr_langsung pada proc_req
-- Schema: DB_PG_SCHEMA di apps/api/.env (default eproc)
-- Eksekusi manual: node script/run-sql-once.mjs docs/database/script/194_alter_proc_req_pola_pr_langsung.sql

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF to_regclass(format('%I.proc_req', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.proc_req tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format('ALTER TABLE %I.proc_req DROP CONSTRAINT IF EXISTS chk_proc_req_pola', v_schema);

    EXECUTE format(
        'UPDATE %I.proc_req SET proc_req_pola = %L WHERE proc_req_pola = %L',
        v_schema,
        'pr_langsung',
        'rup_langsung'
    );

    EXECUTE format(
        'ALTER TABLE %I.proc_req ADD CONSTRAINT chk_proc_req_pola CHECK (proc_req_pola IN (%L, %L, %L))',
        v_schema,
        'pr_langsung',
        'konsolidasi',
        'pemecahan'
    );

    RAISE NOTICE '194: proc_req_pola pr_langsung siap (schema %).', v_schema;
END $$;
