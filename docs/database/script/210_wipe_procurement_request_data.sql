-- =============================================================================
-- 210 — Hapus seluruh data Procurement Request (proc_req*)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Risiko: menghapus semua ProcReq; melepaskan tautan ke paket (paket_proc_req,
--         paket_item.proc_req_item_id). Modul/RBAC tidak disentuh.
--
-- Idempoten (ulang aman bila sudah kosong). Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/210_wipe_procurement_request_data.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.proc_req', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.proc_req tidak ditemukan.', v_schema;
    END IF;

    -- Lepas tautan paket → ProcReq (FK RESTRICT)
    IF to_regclass(format('%I.paket_proc_req', v_schema)) IS NOT NULL THEN
        EXECUTE format('DELETE FROM %I.paket_proc_req', v_schema);
        GET DIAGNOSTICS v_n = ROW_COUNT;
        RAISE NOTICE '210: hapus % baris paket_proc_req.', v_n;
    END IF;

    -- Null-kan referensi item paket ke proc_req_item (tanpa FK)
    IF to_regclass(format('%I.paket_item', v_schema)) IS NOT NULL
       AND EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = v_schema AND table_name = 'paket_item' AND column_name = 'proc_req_item_id'
       ) THEN
        EXECUTE format(
            'UPDATE %I.paket_item SET proc_req_item_id = NULL WHERE proc_req_item_id IS NOT NULL',
            v_schema
        );
        GET DIAGNOSTICS v_n = ROW_COUNT;
        RAISE NOTICE '210: null % baris paket_item.proc_req_item_id.', v_n;
    END IF;

    -- Hapus header ProcReq (anak CASCADE)
    EXECUTE format('DELETE FROM %I.proc_req', v_schema);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '210: hapus % baris proc_req (anak CASCADE).', v_n;
END $$;
