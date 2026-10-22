-- =============================================================================
-- 230 — Hapus tag seed "[Sddd] " (mis. [S220], [S226]) dari judul request & paket
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Lanjutan 229 (yang hanya membuang [S216]).
--
-- Efek   : request.request_judul dan paket.paket_judul yang memuat tag [S + 3 angka]
--          dibersihkan (tag + spasi sesudahnya dibuang). Nomor/kode dokumen
--          (PR-…-S220-NN, PKT-…-S226-NN, PRQ-…-S220-NN) dan log aktivitas TIDAK diubah.
-- Catatan: skrip seed 216/220/226 menghapus data lama lewat nomor/kode dokumen
--          (bukan hanya judul), jadi tetap idempoten setelah judul dibersihkan.
--
-- Idempoten (tanpa tag = tidak ada baris yang berubah). Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/230_strip_tag_seed_dari_judul.sql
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
        SET request_judul = btrim(regexp_replace(request_judul, '\[S[0-9]{3}\]\s*', '', 'g')),
            updated_at = NOW()
        WHERE request_judul ~ '\[S[0-9]{3}\]'
    $sql$, v_schema);
    GET DIAGNOSTICS n_req = ROW_COUNT;

    EXECUTE format($sql$
        UPDATE %I.paket
        SET paket_judul = btrim(regexp_replace(paket_judul, '\[S[0-9]{3}\]\s*', '', 'g')),
            updated_at = NOW()
        WHERE paket_judul ~ '\[S[0-9]{3}\]'
    $sql$, v_schema);
    GET DIAGNOSTICS n_pkt = ROW_COUNT;

    RAISE NOTICE '230: tag seed dibuang — request: %, paket: % (schema %).', n_req, n_pkt, v_schema;
END $$;
