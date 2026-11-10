-- =============================================================================
-- 486 — Sisip tahap Kualifikasi (pra) ke pemetaan Tender & Tender Terbatas
--
-- Schema: DB_PG_SCHEMA di apps/api/.env (proyek ini: eproc)
--
-- Hanya metode yang belum punya slot kualifikasi (kode kualifikasi /
-- prakualifikasi / pascakualifikasi). Posisi: setelah Pengumuman.
-- Flag: default = ya (ikut saat "Muat dari metode"), wajib = tidak,
-- tampil ke vendor = ya. Hari default katalog diisi 5 bila masih kosong.
-- Paket yang sudah tersimpan diubah oleh skrip 487.
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/486_seed_kualifikasi_pra_tender.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_kual uuid;
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    SELECT tahap_id INTO v_kual
      FROM md_tahap
     WHERE tahap_kode = 'kualifikasi'
     LIMIT 1;

    IF v_kual IS NULL THEN
        RAISE EXCEPTION 'Tahap kualifikasi belum ada di katalog.';
    END IF;

    UPDATE md_tahap
       SET default_day = 5,
           updated_at = NOW()
     WHERE tahap_id = v_kual
       AND default_day IS NULL;

    CREATE TEMP TABLE tmp_486_metode ON COMMIT DROP AS
    SELECT m.metode_id, m.instansi_id
      FROM md_metode m
     WHERE m.metode_kode IN ('tender', 'tender-terbatas')
       AND NOT EXISTS (
            SELECT 1
              FROM md_metode_tahap x
              JOIN md_tahap t ON t.tahap_id = x.tahap_id
             WHERE x.metode_id = m.metode_id
               AND t.tahap_kode IN ('kualifikasi', 'prakualifikasi', 'pascakualifikasi')
       );

    SELECT COUNT(*) INTO v_n FROM tmp_486_metode;
    IF v_n = 0 THEN
        RAISE NOTICE '486: tidak ada metode yang perlu disisipi kualifikasi.';
        RETURN;
    END IF;

    -- Geser urutan sementara agar sisipan tidak bentrok dengan unik urutan.
    UPDATE md_metode_tahap mt
       SET metode_tahap_urutan = mt.metode_tahap_urutan + 1000,
           updated_at = NOW()
      FROM tmp_486_metode s
     WHERE mt.metode_id = s.metode_id;

    INSERT INTO md_metode_tahap (
        instansi_id,
        metode_id,
        tahap_id,
        metode_tahap_urutan,
        metode_tahap_wajib,
        metode_tahap_tampil_vendor,
        metode_tahap_default
    )
    SELECT s.instansi_id, s.metode_id, v_kual, 1500, false, true, true
      FROM tmp_486_metode s;

    -- Rapikan: Pengumuman, Kualifikasi, lalu tahap lain sesuai urutan semula.
    WITH ordered AS (
        SELECT mt.metode_tahap_id,
               ROW_NUMBER() OVER (
                   PARTITION BY mt.metode_id
                   ORDER BY
                       CASE t.tahap_kode
                           WHEN 'pengumuman' THEN 0
                           WHEN 'kualifikasi' THEN 1
                           ELSE 2
                       END,
                       mt.metode_tahap_urutan,
                       mt.metode_tahap_id
               ) AS new_urut
          FROM md_metode_tahap mt
          JOIN md_tahap t ON t.tahap_id = mt.tahap_id
          JOIN tmp_486_metode s ON s.metode_id = mt.metode_id
    )
    UPDATE md_metode_tahap mt
       SET metode_tahap_urutan = o.new_urut + 2000,
           updated_at = NOW()
      FROM ordered o
     WHERE mt.metode_tahap_id = o.metode_tahap_id;

    WITH ordered AS (
        SELECT mt.metode_tahap_id,
               ROW_NUMBER() OVER (
                   PARTITION BY mt.metode_id
                   ORDER BY mt.metode_tahap_urutan, mt.metode_tahap_id
               ) AS new_urut
          FROM md_metode_tahap mt
          JOIN tmp_486_metode s ON s.metode_id = mt.metode_id
    )
    UPDATE md_metode_tahap mt
       SET metode_tahap_urutan = o.new_urut,
           updated_at = NOW()
      FROM ordered o
     WHERE mt.metode_tahap_id = o.metode_tahap_id;

    RAISE NOTICE '486: kualifikasi pra disisipkan pada % metode.', v_n;
END $$;
