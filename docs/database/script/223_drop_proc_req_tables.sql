-- =============================================================================
-- 223 — DROP tabel proc_req* (setelah cutover kode ke paket*)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- RISIKO: menghapus skema ProcReq lama. Jalankan HANYA setelah:
--   - skrip 221 (migrasi data) sukses
--   - aplikasi sudah baca/tulis paket* saja
--   - backup tersedia
--
-- Juga menonaktifkan/menghapus paket_proc_req (junction usang).
--
--   ./script/run-pg-sql.sh docs/database/script/223_drop_proc_req_tables.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tbl text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Junction usang
    IF to_regclass(format('%I.paket_proc_req', v_schema)) IS NOT NULL THEN
        EXECUTE format('DROP TABLE IF EXISTS %I.paket_proc_req CASCADE', v_schema);
        RAISE NOTICE '223: drop paket_proc_req.';
    END IF;

    FOREACH v_tbl IN ARRAY ARRAY[
        'proc_req_item_source',
        'proc_req_status_history',
        'proc_req_dokumen',
        'proc_req_persyaratan',
        'proc_req_tahap',
        'proc_req_tim',
        'proc_req_vendor',
        'proc_req_item',
        'proc_req'
    ]
    LOOP
        IF to_regclass(format('%I.%I', v_schema, v_tbl)) IS NOT NULL THEN
            EXECUTE format('DROP TABLE IF EXISTS %I.%I CASCADE', v_schema, v_tbl);
            RAISE NOTICE '223: drop %.', v_tbl;
        END IF;
    END LOOP;

    RAISE NOTICE '223: selesai drop proc_req*.';
END $$;
