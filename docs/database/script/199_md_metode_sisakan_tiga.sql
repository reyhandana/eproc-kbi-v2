-- =============================================================================
-- 199 — Sisakan metode pengadaan: Tender, Tender Terbatas, Penunjukan Langsung
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- 1) Remap FK transaksi (paket / plan_item / request / proc_req) ke metode yang
--    dipertahankan (dummy/uji):
--      mvp-ebidding, tender-prakualifikasi, seleksi-pascakualifikasi → tender
--      pengadaan-langsung, penunjukan-langsung-mitra-bisnis,
--      kerjasama-langsung → penunjukan-langsung
-- 2) Hapus md_metode_tahap + md_dokumen_metode untuk metode yang dibuang
-- 3) Hapus baris md_metode selain tiga yang dipertahankan
-- 4) Rapikan metode_urutan: Tender=10, Tender Terbatas=20, Penunjukan Langsung=30
--
-- Identifikasi keep: metode_kode IN (tender, tender-terbatas, penunjukan-langsung)
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/199_md_metode_sisakan_tiga.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tender uuid;
    v_penunjukan uuid;
    v_deleted int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    SELECT metode_id INTO v_tender FROM md_metode WHERE metode_kode = 'tender' LIMIT 1;
    SELECT metode_id INTO v_penunjukan FROM md_metode WHERE metode_kode = 'penunjukan-langsung' LIMIT 1;

    IF v_tender IS NULL OR v_penunjukan IS NULL THEN
        RAISE EXCEPTION
            'Metode keep tidak lengkap (tender=%; penunjukan-langsung=%).',
            v_tender, v_penunjukan;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM md_metode WHERE metode_kode = 'tender-terbatas') THEN
        RAISE EXCEPTION 'Metode tender-terbatas tidak ditemukan.';
    END IF;

    -- ── Remap transaksi ke Tender ──
    UPDATE paket SET metode_id = v_tender, updated_at = NOW()
     WHERE metode_id IN (
         SELECT metode_id FROM md_metode
          WHERE metode_kode IN ('mvp-ebidding', 'tender-prakualifikasi', 'seleksi-pascakualifikasi')
     );
    UPDATE plan_item SET metode_id = v_tender, updated_at = NOW()
     WHERE metode_id IN (
         SELECT metode_id FROM md_metode
          WHERE metode_kode IN ('mvp-ebidding', 'tender-prakualifikasi', 'seleksi-pascakualifikasi')
     );
    UPDATE request SET metode_id = v_tender, updated_at = NOW()
     WHERE metode_id IN (
         SELECT metode_id FROM md_metode
          WHERE metode_kode IN ('mvp-ebidding', 'tender-prakualifikasi', 'seleksi-pascakualifikasi')
     );
    UPDATE proc_req SET metode_id = v_tender, updated_at = NOW()
     WHERE metode_id IN (
         SELECT metode_id FROM md_metode
          WHERE metode_kode IN ('mvp-ebidding', 'tender-prakualifikasi', 'seleksi-pascakualifikasi')
     );

    -- ── Remap transaksi ke Penunjukan Langsung ──
    UPDATE paket SET metode_id = v_penunjukan, updated_at = NOW()
     WHERE metode_id IN (
         SELECT metode_id FROM md_metode
          WHERE metode_kode IN (
              'pengadaan-langsung',
              'penunjukan-langsung-mitra-bisnis',
              'kerjasama-langsung'
          )
     );
    UPDATE plan_item SET metode_id = v_penunjukan, updated_at = NOW()
     WHERE metode_id IN (
         SELECT metode_id FROM md_metode
          WHERE metode_kode IN (
              'pengadaan-langsung',
              'penunjukan-langsung-mitra-bisnis',
              'kerjasama-langsung'
          )
     );
    UPDATE request SET metode_id = v_penunjukan, updated_at = NOW()
     WHERE metode_id IN (
         SELECT metode_id FROM md_metode
          WHERE metode_kode IN (
              'pengadaan-langsung',
              'penunjukan-langsung-mitra-bisnis',
              'kerjasama-langsung'
          )
     );
    UPDATE proc_req SET metode_id = v_penunjukan, updated_at = NOW()
     WHERE metode_id IN (
         SELECT metode_id FROM md_metode
          WHERE metode_kode IN (
              'pengadaan-langsung',
              'penunjukan-langsung-mitra-bisnis',
              'kerjasama-langsung'
          )
     );

    -- ── Hapus anak master untuk metode yang dibuang ──
    DELETE FROM md_metode_tahap
     WHERE metode_id IN (
         SELECT metode_id FROM md_metode
          WHERE metode_kode NOT IN ('tender', 'tender-terbatas', 'penunjukan-langsung')
     );
    DELETE FROM md_dokumen_metode
     WHERE metode_id IN (
         SELECT metode_id FROM md_metode
          WHERE metode_kode NOT IN ('tender', 'tender-terbatas', 'penunjukan-langsung')
     );

    DELETE FROM md_metode
     WHERE metode_kode NOT IN ('tender', 'tender-terbatas', 'penunjukan-langsung');
    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    UPDATE md_metode SET metode_urutan = 10, updated_at = NOW() WHERE metode_kode = 'tender';
    UPDATE md_metode SET metode_urutan = 20, updated_at = NOW() WHERE metode_kode = 'tender-terbatas';
    UPDATE md_metode SET metode_urutan = 30, updated_at = NOW() WHERE metode_kode = 'penunjukan-langsung';

    RAISE NOTICE '199: hapus % metode; sisa Tender / Tender Terbatas / Penunjukan Langsung (schema %).',
        v_deleted, v_schema;
END $$;
