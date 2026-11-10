-- =============================================================================
-- 487 — Sisip tahap Kualifikasi (pra) ke jadwal paket yang sudah tersimpan
--
-- Schema: DB_PG_SCHEMA di apps/api/.env (proyek ini: eproc)
--
-- Menyusul skrip 486 (pemetaan metode). Paket Tender dan Tender Terbatas
-- yang belum punya slot kualifikasi / prakualifikasi / pascakualifikasi
-- mendapat baris paket_tahap setelah Pengumuman.
--
--   - Tahap sesudah Pengumuman masih pending: Kualifikasi = pending.
--     Jendela tanggal = default_day katalog (minimal 1, bawaan 5).
--     Jadwal tahap sesudahnya digeser sepanjang jendela itu.
--   - Ada tahap sesudah Pengumuman yang sudah ongoing/closed:
--     Kualifikasi = skipped. Jadwal yang sudah lewat tidak digeser.
--
-- Wajib mengikuti pemetaan metode (saat ini tidak wajib).
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/487_seed_paket_tahap_kualifikasi_pra.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_kual uuid;
    v_hari int;
    v_n int := 0;
    v_skip int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    SELECT tahap_id, GREATEST(COALESCE(default_day, 5), 1)
      INTO v_kual, v_hari
      FROM md_tahap
     WHERE tahap_kode = 'kualifikasi'
     LIMIT 1;

    IF v_kual IS NULL THEN
        RAISE EXCEPTION 'Tahap kualifikasi belum ada di katalog.';
    END IF;

    CREATE TEMP TABLE tmp_487 ON COMMIT DROP AS
    SELECT p.paket_id,
           pg.paket_tahap_urutan AS urut_pengumuman,
           pg.paket_tahap_mulai AS mulai_pengumuman,
           pg.paket_tahap_selesai AS selesai_pengumuman,
           pg.created_by,
           COALESCE(mt.metode_tahap_wajib, false) AS wajib,
           EXISTS (
               SELECT 1
                 FROM paket_tahap lanjut
                WHERE lanjut.paket_id = p.paket_id
                  AND lanjut.paket_tahap_urutan > pg.paket_tahap_urutan
                  AND lanjut.paket_tahap_status IN ('ongoing', 'closed')
           ) AS sudah_lewat
      FROM paket p
      JOIN md_metode m ON m.metode_id = p.metode_id
      JOIN md_metode_tahap mt
        ON mt.metode_id = m.metode_id
       AND mt.tahap_id = v_kual
       AND mt.metode_tahap_default
      JOIN paket_tahap pg ON pg.paket_id = p.paket_id
      JOIN md_tahap tpg ON tpg.tahap_id = pg.tahap_id AND tpg.tahap_kode = 'pengumuman'
     WHERE m.metode_kode IN ('tender', 'tender-terbatas')
       AND NOT EXISTS (
            SELECT 1
              FROM paket_tahap x
              JOIN md_tahap tx ON tx.tahap_id = x.tahap_id
             WHERE x.paket_id = p.paket_id
               AND tx.tahap_kode IN ('kualifikasi', 'prakualifikasi', 'pascakualifikasi')
       );

    SELECT COUNT(*) INTO v_n FROM tmp_487;
    SELECT COUNT(*) INTO v_skip FROM tmp_487 WHERE sudah_lewat;
    IF v_n = 0 THEN
        RAISE NOTICE '487: tidak ada paket yang perlu disisipi kualifikasi.';
        RETURN;
    END IF;

    -- Geser urutan sementara agar sisipan tidak bentrok dengan unik urutan.
    UPDATE paket_tahap pt
       SET paket_tahap_urutan = pt.paket_tahap_urutan + 1000,
           updated_at = NOW()
      FROM tmp_487 s
     WHERE pt.paket_id = s.paket_id
       AND pt.paket_tahap_urutan > s.urut_pengumuman;

    -- Paket yang masih di depan: geser tanggal tahap sesudah Pengumuman.
    UPDATE paket_tahap pt
       SET paket_tahap_mulai = pt.paket_tahap_mulai + make_interval(days => v_hari),
           paket_tahap_selesai = pt.paket_tahap_selesai + make_interval(days => v_hari),
           updated_at = NOW()
      FROM tmp_487 s
     WHERE pt.paket_id = s.paket_id
       AND pt.paket_tahap_urutan > 1000
       AND NOT s.sudah_lewat;

    INSERT INTO paket_tahap (
        paket_id,
        tahap_id,
        paket_tahap_urutan,
        paket_tahap_status,
        paket_tahap_mulai,
        paket_tahap_selesai,
        paket_tahap_wajib,
        created_by,
        updated_by
    )
    SELECT s.paket_id,
           v_kual,
           s.urut_pengumuman + 1,
           CASE WHEN s.sudah_lewat THEN 'skipped' ELSE 'pending' END,
           CASE
               WHEN s.sudah_lewat THEN COALESCE(s.selesai_pengumuman, s.mulai_pengumuman)
               ELSE COALESCE(s.selesai_pengumuman, s.mulai_pengumuman, NOW())
                    + make_interval(days => 1)
           END,
           CASE
               WHEN s.sudah_lewat THEN COALESCE(s.selesai_pengumuman, s.mulai_pengumuman)
               ELSE COALESCE(s.selesai_pengumuman, s.mulai_pengumuman, NOW())
                    + make_interval(days => v_hari)
           END,
           s.wajib,
           s.created_by,
           s.created_by
      FROM tmp_487 s;

    UPDATE paket_tahap pt
       SET paket_tahap_urutan = pt.paket_tahap_urutan - 999,
           updated_at = NOW()
      FROM tmp_487 s
     WHERE pt.paket_id = s.paket_id
       AND pt.paket_tahap_urutan > 1000;

    RAISE NOTICE '487: kualifikasi pra disisipkan pada % paket (% dilewati karena tahap sesudahnya sudah berjalan).',
        v_n, v_skip;
END $$;
