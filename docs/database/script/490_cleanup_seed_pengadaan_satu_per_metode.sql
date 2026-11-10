-- =============================================================================
-- 490 — Bersihkan data uji pengadaan: satu per metode
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Dipertahankan (permintaan + paket bernomor sama):
--   pengadaan-langsung  PR/PRQ-2026-0429  (lebih baru di antara dua yang setara)
--   penunjukan-langsung PR/PRQ-2026-0427  (lebih baru di antara dua yang setara)
--   tender              PR/PRQ-2026-0421  (sudah punya pendaftar dan undangan)
--   tender-terbatas     PR/PRQ-2026-0001  (status berjalan, tahap sudah aktif)
--
-- Dihapus: paket dan permintaan lain, termasuk draf/pending uji tender.
-- Anak paket ikut terhapus lewat ON DELETE CASCADE. Jejak persetujuan
-- dan tautan skor/riwayat vendor ke paket yang dihapus dibersihkan dulu.
--
-- Eksekusi setelah konfirmasi:
--   bash script/run-pg-sql.sh docs/database/script/490_cleanup_seed_pengadaan_satu_per_metode.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_paket int;
    v_request int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    IF to_regclass(format('%I.paket', v_schema)) IS NULL
        OR to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel paket atau request tidak ada di schema %.', v_schema;
    END IF;

    CREATE TEMP TABLE _keep_paket ON COMMIT DROP AS
    SELECT paket_id, paket_kode
    FROM paket
    WHERE paket_kode IN (
        'PRQ-2026-0429',
        'PRQ-2026-0427',
        'PRQ-2026-0421',
        'PRQ-2026-0001'
    );

    CREATE TEMP TABLE _keep_request ON COMMIT DROP AS
    SELECT request_id, request_nomor
    FROM request
    WHERE request_nomor IN (
        'PR-2026-0429',
        'PR-2026-0427',
        'PR-2026-0421',
        'PR-2026-0001'
    );

    IF (SELECT count(*) FROM _keep_paket) <> 4 THEN
        RAISE EXCEPTION 'Empat paket yang dipertahankan tidak lengkap. Skrip dihentikan.';
    END IF;
    IF (SELECT count(*) FROM _keep_request) <> 4 THEN
        RAISE EXCEPTION 'Empat permintaan yang dipertahankan tidak lengkap. Skrip dihentikan.';
    END IF;

    CREATE TEMP TABLE _drop_dokumen ON COMMIT DROP AS
    SELECT paket_id AS dokumen_id FROM paket WHERE paket_id NOT IN (SELECT paket_id FROM _keep_paket)
    UNION
    SELECT request_id FROM request WHERE request_id NOT IN (SELECT request_id FROM _keep_request);

    IF to_regclass(format('%I.approval_tugas', v_schema)) IS NOT NULL
        AND to_regclass(format('%I.approval_instance', v_schema)) IS NOT NULL THEN
        DELETE FROM approval_tugas t
        USING approval_instance i
        WHERE t.approval_instance_id = i.approval_instance_id
          AND i.approval_instance_dokumen_id IN (SELECT dokumen_id::text FROM _drop_dokumen);

        DELETE FROM approval_instance
        WHERE approval_instance_dokumen_id IN (SELECT dokumen_id::text FROM _drop_dokumen);
    END IF;

    IF to_regclass(format('%I.vendor_riwayat', v_schema)) IS NOT NULL THEN
        UPDATE vendor_riwayat
        SET paket_id = NULL
        WHERE paket_id IS NOT NULL
          AND paket_id NOT IN (SELECT paket_id FROM _keep_paket);
    END IF;

    IF to_regclass(format('%I.vendor_skor', v_schema)) IS NOT NULL THEN
        UPDATE vendor_skor
        SET paket_id = NULL
        WHERE paket_id IS NOT NULL
          AND paket_id NOT IN (SELECT paket_id FROM _keep_paket);
    END IF;

    DELETE FROM paket
    WHERE paket_id NOT IN (SELECT paket_id FROM _keep_paket);
    GET DIAGNOSTICS v_paket = ROW_COUNT;

    DELETE FROM request
    WHERE request_id NOT IN (SELECT request_id FROM _keep_request);
    GET DIAGNOSTICS v_request = ROW_COUNT;

    RAISE NOTICE '490: paket dihapus %, permintaan dihapus %. Tersisa 4 paket dan 4 permintaan.', v_paket, v_request;
END $$;
