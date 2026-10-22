-- =============================================================================
-- 229 — Hapus tag "[S216] " dari judul data contoh seed 216
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Efek   : request.request_judul dan paket.paket_judul yang memuat "[S216]"
--          dibersihkan (tag + spasi sesudahnya dibuang). Nomor PR (PR-{tahun}-S216-NN)
--          dan data lain TIDAK diubah; log aktivitas (fw_log_activity) dibiarkan.
-- Catatan: skrip 216 bila dijalankan ulang menghapus PR lewat nomor
--          (PR-{tahun}-S216-%), jadi tetap idempoten walau judul sudah tanpa tag.
--
-- Idempoten (tanpa tag = tidak ada baris yang berubah). Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/229_strip_tag_s216_dari_judul_seed.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    n_req int;
    n_pkt int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        UPDATE %I.request
        SET request_judul = btrim(regexp_replace(request_judul, '\[S216\]\s*', '', 'g')),
            updated_at = NOW()
        WHERE request_judul LIKE '%%[S216]%%'
    $sql$, v_schema);
    GET DIAGNOSTICS n_req = ROW_COUNT;

    EXECUTE format($sql$
        UPDATE %I.paket
        SET paket_judul = btrim(regexp_replace(paket_judul, '\[S216\]\s*', '', 'g')),
            updated_at = NOW()
        WHERE paket_judul LIKE '%%[S216]%%'
    $sql$, v_schema);
    GET DIAGNOSTICS n_pkt = ROW_COUNT;

    RAISE NOTICE '229: tag [S216] dibuang — request: %, paket: % (schema %).', n_req, n_pkt, v_schema;
END $$;
