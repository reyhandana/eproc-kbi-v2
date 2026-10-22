-- =============================================================================
-- 239 — Reset status tahapan paket (siapkan alur sequential ketat)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Tujuan: hilangkan ongoing dobel / closed loncat — semua tahap kembali `pending`,
--         hapus tanggal aktual buka/tutup. Jadwal rencana (mulai/selesai) tetap.
-- Tidak menghapus data domain (pengumuman, aanwijzing, undangan, dll.).
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/239_reset_paket_tahap_status_sequential.sql
--   (atau psql sebagai owner tabel bila itgfwnode tidak punya UPDATE)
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

    EXECUTE format($sql$
        UPDATE %1$I.paket_tahap
        SET
            paket_tahap_status = 'pending',
            paket_tahap_dibuka_pada = NULL,
            paket_tahap_ditutup_pada = NULL,
            updated_at = NOW()
        WHERE paket_tahap_status IS DISTINCT FROM 'pending'
           OR paket_tahap_dibuka_pada IS NOT NULL
           OR paket_tahap_ditutup_pada IS NOT NULL
    $sql$, v_schema);
    GET DIAGNOSTICS v_n = ROW_COUNT;

    RAISE NOTICE '239: reset % baris paket_tahap → pending (aktual dikosongkan).', v_n;
END $$;
