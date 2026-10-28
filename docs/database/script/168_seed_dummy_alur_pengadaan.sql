-- =============================================================================
-- 168 — Seed dummy: alur pengadaan terhubung RUP → Permintaan → ProcReq → Paket → Tahapan → Penyedia
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 120 (akun dummy), 135/140/142 ("Dummy PR 1..10" + RUP), 145 (md_metode_tahap), 146, 164–166, 167 (penyedia)
--
-- Isi:
--   • Pemetaan tahap metode "Tender" (terbuka): pengumuman → aanwijzing → beauty contest (opsional) → SPH →
--     evaluasi teknis → klarifikasi/negosiasi → penetapan → masa sanggah → PO/SPK → kontrak
--   • 6 skenario paket (tiap paket dibentuk dari ProcReq baru ← "Dummy PR n" ← RUP), masing-masing di posisi tahap berbeda:
--       S1 Pengumuman berjalan (periode aktif)  — uji Apply penyedia (belum ada yang apply)
--       S2 Aanwijzing berjalan                  — kehadiran, tanya jawab, forum final, berkas
--       S3 Pemasukan SPH berjalan               — ronde, penawaran tersegel, pemeriksaan (lengkap/revisi)
--       S4 Evaluasi teknis berjalan             — matriks penilaian (draf, nilai sebagian)
--       S5 Masa sanggah berjalan                — hasil evaluasi, negosiasi, penetapan pemenang (Alfa), sanggah (Gamma)
--       S6 PO/SPK berjalan                      — kontrak + PO/SPK + dokumen SPK (pemenang Gamma)
--   • Keikutsertaan penyedia (apply: Alfa, Gamma, Epsilon; undangan: Beta pada S3) lengkap dengan persyaratan + pakta
-- Idempoten: skenario dilewati bila paket "Paket Uji S{n} –" sudah ada. Berkas memakai tautan contoh /storage/seed/lorem-ipsum.pdf.
-- Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/168_seed_dummy_alur_pengadaan.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_config_tenant uuid := 'a19e0000-0000-4000-8000-000000000001';
    v_alfa uuid := 'a19e0010-0000-4000-8000-000000000001';
    v_beta uuid := 'a19e0010-0000-4000-8000-000000000002';
    v_gamma uuid := 'a19e0010-0000-4000-8000-000000000003';
    v_epsilon uuid := 'a19e0010-0000-4000-8000-000000000005';
    v_tender uuid; v_terbatas uuid; v_actor text; v_kode_tahap text[] := ARRAY['pengumuman','aanwijzing','beauty_contest','penawaran_harga','evaluasi','klarifikasi_negosiasi','penetapan_pemenang','masa_sanggah','po_spk','kontrak'];
    sc record; v_req record; v_it record; v_pr uuid; v_item uuid; v_paket uuid; v_judul text; v_nomor text; v_kode text; v_max int; v_hps numeric; v_eval uuid; v_jenis uuid;
    v_t0 timestamptz := date_trunc('day', now()) - interval '20 days';
    v_status text; v_cur int; i int; v_pt uuid; v_peng uuid; v_ap uuid; v_vend uuid; v_vendors uuid[]; v_pers record;
    v_aanw uuid; v_ronde uuid; v_tipe uuid; v_sub uuid; v_head1 uuid; v_head2 uuid; v_sub1 uuid[]; v_pen uuid; v_kon uuid; v_neg uuid; v_sg uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    SELECT user_id INTO v_actor FROM fw_users WHERE username = 'dummy.staf-tdr';
    IF v_actor IS NULL THEN RAISE EXCEPTION 'Akun dummy.staf-tdr tidak ditemukan (seed 120).'; END IF;
    IF NOT EXISTS (SELECT 1 FROM vendor WHERE vendor_id = v_gamma) THEN RAISE EXCEPTION 'Penyedia dummy belum ada. Jalankan 167 terlebih dahulu.'; END IF;
    SELECT metode_id INTO v_tender FROM md_metode WHERE instansi_id = v_instansi AND metode_kode = 'tender';
    SELECT metode_id INTO v_terbatas FROM md_metode WHERE instansi_id = v_instansi AND metode_kode = 'tender-terbatas';
    IF v_tender IS NULL OR v_terbatas IS NULL THEN RAISE EXCEPTION 'Metode tender / tender-terbatas tidak ditemukan.'; END IF;
    SELECT jenis_pengadaan_id INTO v_jenis FROM md_jenis_pengadaan WHERE instansi_id = v_instansi ORDER BY jenis_pengadaan_id LIMIT 1;
    SELECT bidding_tipe_ronde_id INTO v_tipe FROM md_bidding_tipe_ronde WHERE bidding_tipe_ronde_kode = 'harga';

    -- ───────── 0. Pemetaan tahap metode "Tender" (terbuka) ─────────
    INSERT INTO md_metode_tahap (instansi_id, metode_id, tahap_id, metode_tahap_urutan, metode_tahap_wajib, metode_tahap_tampil_vendor, metode_tahap_default, created_by)
    SELECT v_instansi, v_tender, t.tahap_id, k.urutan, k.wajib, k.vendor, true, v_actor
      FROM (VALUES ('pengumuman', 1, true, true), ('aanwijzing', 2, true, true), ('beauty_contest', 3, false, true), ('penawaran_harga', 4, true, true),
                   ('evaluasi', 5, true, false), ('klarifikasi_negosiasi', 6, true, true), ('penetapan_pemenang', 7, true, true),
                   ('masa_sanggah', 8, true, true), ('po_spk', 9, true, true), ('kontrak', 10, true, true)) AS k(kode, urutan, wajib, vendor)
      JOIN md_tahap t ON t.tahap_kode = k.kode
     WHERE NOT EXISTS (SELECT 1 FROM md_metode_tahap x WHERE x.instansi_id = v_instansi AND x.metode_id = v_tender AND x.tahap_id = t.tahap_id);

    -- ───────── 1. Skenario paket ─────────
    FOR sc IN
        SELECT * FROM (VALUES
            (1, 7,  'pengumuman', 'Furnitur Ruang Rapat'),
            (2, 8,  'aanwijzing', 'Layanan Kebersihan'),
            (3, 9,  'sph',        'Lisensi Perangkat Lunak'),
            (4, 10, 'evaluasi',   'Audit Sistem Informasi'),
            (5, 3,  'sanggah',    'Pemeliharaan AC Gedung'),
            (6, 4,  'po_spk',     'Perangkat Jaringan Kantor')
        ) AS s(no, req_n, progress, nama)
    LOOP
        CONTINUE WHEN EXISTS (SELECT 1 FROM paket WHERE instansi_id = v_instansi AND paket_judul LIKE 'Paket Uji S' || sc.no || ' –%');

        -- ProcReq dari item permintaan yang belum dialokasikan ("Dummy PR n").
        SELECT r.request_id, r.organisasi_id, r.unit_id, r.request_judul INTO v_req
          FROM request r WHERE r.tenant_id = v_instansi AND r.request_judul LIKE 'Dummy PR ' || sc.req_n || ' –%' LIMIT 1;
        CONTINUE WHEN v_req.request_id IS NULL;
        SELECT li.* INTO v_it FROM request_lingkup_item li JOIN request_lingkup l USING (request_lingkup_id)
          WHERE l.request_id = v_req.request_id
            AND NOT EXISTS (SELECT 1 FROM proc_req_item_source s WHERE s.request_lingkup_item_id = li.request_lingkup_item_id)
          ORDER BY li.request_lingkup_item_urutan, li.request_lingkup_item_id LIMIT 1;
        CONTINUE WHEN v_it.request_lingkup_item_id IS NULL;

        SELECT COALESCE(MAX(CAST(substring(proc_req_nomor FROM '[0-9]+$') AS int)), 0) + 1 INTO v_max
          FROM proc_req WHERE instansi_id = v_instansi AND proc_req_nomor LIKE 'PRQ-2026-%';
        v_nomor := 'PRQ-2026-' || lpad(v_max::text, 4, '0');
        v_hps := round(v_it.request_lingkup_item_qty * v_it.request_lingkup_item_harga_satuan, 2);
        v_judul := 'Dummy ProcReq S' || sc.no || ' – ' || v_it.request_lingkup_item_nama;
        v_pr := gen_random_uuid(); v_item := gen_random_uuid();

        INSERT INTO proc_req (proc_req_id, tenant_id, proc_req_nomor, proc_req_judul, proc_req_deskripsi, proc_req_pola, proc_req_status,
            organisasi_id, unit_id, tahun_anggaran, kategori, metode_id, jenis_pengadaan_id, jenis_kontrak, lokasi, sumber_anggaran,
            kode_anggaran, pagu, hps, tkdn, kbli, tgl_mulai, tgl_selesai, created_by, updated_by, approved_by)
        VALUES (v_pr, v_instansi, v_nomor, v_judul, 'Data uji skenario S' || sc.no || ': dibentuk dari ' || v_req.request_judul, 'pemecahan', 'disetujui',
            v_req.organisasi_id, v_req.unit_id, 2026, 'Barang', v_tender, v_jenis, 'lumsum', 'Kantor Pusat', 'RKAP 2026',
            'RKAP-2026-S' || lpad(sc.no::text, 3, '0'), v_hps, v_hps, 40, ARRAY['62011'], v_t0::date, (v_t0 + interval '90 days')::date, v_actor, v_actor, v_actor);
        INSERT INTO proc_req_item (proc_req_item_id, tenant_id, proc_req_id, nama, qty, satuan, harga_satuan, subtotal, urutan, created_by, updated_by)
        VALUES (v_item, v_instansi, v_pr, v_it.request_lingkup_item_nama, v_it.request_lingkup_item_qty, v_it.request_lingkup_item_satuan, v_it.request_lingkup_item_harga_satuan, v_hps, 1, v_actor, v_actor);
        INSERT INTO proc_req_item_source (tenant_id, proc_req_item_id, request_lingkup_item_id, qty_alokasi, nilai_alokasi, created_by)
        VALUES (v_instansi, v_item, v_it.request_lingkup_item_id, v_it.request_lingkup_item_qty, v_hps, v_actor);
        INSERT INTO proc_req_tahap (tenant_id, proc_req_id, tahap_id, urutan, mulai, selesai, wajib, created_by)
        SELECT v_instansi, v_pr, mt.tahap_id, mt.metode_tahap_urutan, v_t0 + ((mt.metode_tahap_urutan - 1) * interval '5 days'),
               v_t0 + (mt.metode_tahap_urutan * interval '5 days') - interval '1 second', mt.metode_tahap_wajib, v_actor
          FROM md_metode_tahap mt WHERE mt.tenant_id = v_instansi AND mt.metode_id = v_tender AND mt.metode_tahap_default;
        INSERT INTO proc_req_persyaratan (tenant_id, proc_req_id, nama, wajib, dipilih, urutan, created_by) VALUES
            (v_instansi, v_pr, 'NIB / Izin Usaha', true, true, 1, v_actor), (v_instansi, v_pr, 'NPWP', true, true, 2, v_actor),
            (v_instansi, v_pr, 'Surat Penawaran', true, true, 3, v_actor), (v_instansi, v_pr, 'Brosur / Katalog Produk', false, true, 4, v_actor);
        INSERT INTO proc_req_tim (tenant_id, proc_req_id, user_id, peran, created_by) VALUES (v_instansi, v_pr, v_actor, 'pengadaan', v_actor);
        INSERT INTO proc_req_status_history (tenant_id, proc_req_id, status_dari, status_ke, user_id, catatan) VALUES
            (v_instansi, v_pr, NULL, 'draft', v_actor, 'Data uji'), (v_instansi, v_pr, 'draft', 'disetujui', v_actor, 'Data uji: disetujui');

        -- Paket dari ProcReq.
        v_status := CASE sc.progress WHEN 'pengumuman' THEN 'published' WHEN 'evaluasi' THEN 'evaluasi' ELSE 'berjalan' END;
        SELECT evaluasi_metode_id INTO v_eval FROM md_metode WHERE metode_id = v_tender;
        SELECT COALESCE(MAX(CAST(substring(paket_kode FROM '[0-9]+$') AS int)), 0) + 1 INTO v_max FROM paket WHERE instansi_id = v_instansi AND paket_kode LIKE 'PKT-2026-%';
        v_kode := 'PKT-2026-' || lpad(v_max::text, 4, '0');
        v_paket := gen_random_uuid();
        INSERT INTO paket (paket_id, tenant_id, paket_kode, metode_id, evaluasi_metode_id, paket_pic_user_id, paket_judul, paket_deskripsi, paket_hps, paket_pagu,
            paket_tkdn, paket_status, organisasi_id, unit_id, tahun_anggaran, jenis_pengadaan_id, kategori, jenis_kontrak, lokasi, sumber_anggaran, kode_anggaran, created_by, updated_by)
        VALUES (v_paket, v_instansi, v_kode, v_tender, v_eval, v_actor, 'Paket Uji S' || sc.no || ' – ' || v_it.request_lingkup_item_nama,
            'Data uji skenario S' || sc.no || ' (' || sc.progress || '), dibentuk dari Procurement Request ' || v_nomor, v_hps, v_hps, 40, v_status,
            v_req.organisasi_id, v_req.unit_id, 2026, v_jenis, 'Barang', 'lumsum', 'Kantor Pusat', 'RKAP 2026', 'RKAP-2026-S' || lpad(sc.no::text, 3, '0'), v_actor, v_actor);
        INSERT INTO paket_detail (paket_id, tenant_id, paket_tanggal_mulai, paket_tanggal_selesai, paket_tanggal_publish, paket_kbli, created_by, updated_by)
        VALUES (v_paket, v_instansi, v_t0::date, (v_t0 + interval '90 days')::date, v_t0 + interval '1 day', ARRAY['62011'], v_actor, v_actor);
        INSERT INTO paket_proc_req (tenant_id, paket_id, proc_req_id, aktif, created_by) VALUES (v_instansi, v_paket, v_pr, true, v_actor);
        UPDATE proc_req SET proc_req_status = 'menjadi_paket', updated_by = v_actor, updated_at = now() WHERE proc_req_id = v_pr;
        INSERT INTO proc_req_status_history (tenant_id, proc_req_id, status_dari, status_ke, user_id, catatan) VALUES (v_instansi, v_pr, 'disetujui', 'menjadi_paket', v_actor, 'Menjadi paket ' || v_kode);
        INSERT INTO paket_item (tenant_id, paket_id, proc_req_item_id, nama, spesifikasi, qty, satuan, harga_satuan, subtotal, urutan, created_by)
          SELECT v_instansi, v_paket, i.proc_req_item_id, i.nama, i.spesifikasi, i.qty, i.satuan, i.harga_satuan, i.subtotal, 1, v_actor FROM proc_req_item i WHERE i.proc_req_id = v_pr;
        INSERT INTO paket_persyaratan (tenant_id, paket_id, nama, wajib, dipilih, keterangan, urutan, created_by)
          SELECT v_instansi, v_paket, s.nama, s.wajib, s.dipilih, NULL, s.urutan, v_actor FROM proc_req_persyaratan s WHERE s.proc_req_id = v_pr;
        INSERT INTO paket_tim (tenant_id, paket_id, user_id, peran, created_by) SELECT v_instansi, v_paket, user_id, peran, v_actor FROM proc_req_tim WHERE proc_req_id = v_pr;
        INSERT INTO paket_status_history (tenant_id, paket_id, status_dari, status_ke, user_id, catatan) VALUES
            (v_instansi, v_paket, NULL, 'draft', v_actor, 'Dibentuk dari Procurement Request (data uji)'),
            (v_instansi, v_paket, 'draft', 'published', v_actor, 'Diumumkan (data uji)');
        IF v_status <> 'published' THEN
            INSERT INTO paket_status_history (tenant_id, paket_id, status_dari, status_ke, user_id, catatan) VALUES (v_instansi, v_paket, 'published', v_status, v_actor, 'Data uji');
        END IF;

        -- Tahapan: sebelum posisi sekarang = selesai (beauty contest dilewati), posisi sekarang = berjalan, sisanya menunggu.
        v_cur := CASE sc.progress WHEN 'pengumuman' THEN 1 WHEN 'aanwijzing' THEN 2 WHEN 'sph' THEN 4 WHEN 'evaluasi' THEN 5 WHEN 'sanggah' THEN 8 ELSE 9 END;
        FOR i IN 1..array_length(v_kode_tahap, 1) LOOP
            INSERT INTO paket_tahap (paket_tahap_id, tenant_id, paket_id, tahap_id, paket_tahap_urutan, paket_tahap_status, paket_tahap_dibuka_pada, paket_tahap_ditutup_pada,
                paket_tahap_mulai, paket_tahap_selesai, paket_tahap_wajib, created_by, updated_by)
            SELECT gen_random_uuid(), v_instansi, v_paket, t.tahap_id, t.urutan,
                   CASE WHEN i < v_cur THEN CASE WHEN v_kode_tahap[i] = 'beauty_contest' THEN 'skipped' ELSE 'closed' END WHEN i = v_cur THEN 'ongoing' ELSE 'pending' END,
                   CASE WHEN i <= v_cur AND NOT (i < v_cur AND v_kode_tahap[i] = 'beauty_contest') THEN t.mulai END,
                   CASE WHEN i < v_cur AND v_kode_tahap[i] <> 'beauty_contest' THEN t.selesai END,
                   t.mulai, t.selesai, t.wajib, v_actor, v_actor
              FROM proc_req_tahap t JOIN md_tahap mt ON mt.tahap_id = t.tahap_id
             WHERE t.proc_req_id = v_pr AND mt.tahap_kode = v_kode_tahap[i];
        END LOOP;

        -- Pengumuman resmi + dokumen paket (semua skenario: sudah diterbitkan; S1 periodenya masih berjalan).
        SELECT pt.paket_tahap_id INTO v_pt FROM paket_tahap pt JOIN md_tahap t USING (tahap_id) WHERE pt.paket_id = v_paket AND t.tahap_kode = 'pengumuman';
        v_peng := gen_random_uuid();
        INSERT INTO paket_pengumuman (paket_pengumuman_id, tenant_id, paket_id, paket_tahap_id, pengumuman_nomor, pengumuman_judul, pengumuman_uraian, pengumuman_mulai,
            pengumuman_batas_akhir, pengumuman_kontak_nama, pengumuman_kontak_email, pengumuman_kontak_telp, pengumuman_status, pengumuman_revisi,
            pengumuman_diterbitkan_pada, pengumuman_diterbitkan_oleh, created_by, updated_by)
        VALUES (v_peng, v_instansi, v_paket, v_pt, 'PENG-2026-09' || lpad(sc.no::text, 2, '0'), 'Pengumuman Tender ' || v_it.request_lingkup_item_nama,
            'Panitia mengundang penyedia yang memenuhi syarat untuk mengikuti pengadaan ' || v_it.request_lingkup_item_nama || '. Penawaran disampaikan melalui aplikasi sesuai jadwal tahapan.',
            CASE WHEN sc.progress = 'pengumuman' THEN now() - interval '3 days' ELSE v_t0 + interval '1 day' END,
            CASE WHEN sc.progress = 'pengumuman' THEN now() + interval '6 days' ELSE v_t0 + interval '6 days' END,
            'Panitia Pengadaan', 'pengadaan@dummy.test', '021-555-0100', 'diterbitkan', 0,
            CASE WHEN sc.progress = 'pengumuman' THEN now() - interval '3 days' ELSE v_t0 + interval '1 day' END, v_actor, v_actor, v_actor);
        INSERT INTO paket_dokumen (tenant_id, paket_id, paket_dokumen_jenis, paket_dokumen_versi, paket_dokumen_nama, paket_dokumen_label, paket_dokumen_publik, paket_dokumen_rahasia, created_by)
        VALUES (v_instansi, v_paket, 'tor_kak', 1, 'KAK ' || v_it.request_lingkup_item_nama, 'Kerangka Acuan Kerja', true, false, v_actor);
        INSERT INTO paket_dokumen (tenant_id, paket_id, paket_dokumen_jenis, paket_dokumen_versi, paket_dokumen_nama, paket_dokumen_rahasia, paket_dokumen_publik, created_by)
        VALUES (v_instansi, v_paket, 'hps', 1, 'HPS ' || v_it.request_lingkup_item_nama, true, false, v_actor);
        INSERT INTO paket_dokumen (tenant_id, paket_id, paket_dokumen_jenis, paket_dokumen_versi, paket_dokumen_url, paket_dokumen_nama, paket_dokumen_label, paket_dokumen_publik, paket_dokumen_rahasia, paket_pengumuman_id, created_by)
        VALUES (v_instansi, v_paket, 'lainnya', 2, '/storage/seed/lorem-ipsum.pdf', 'Syarat dan Ketentuan Umum', 'Lampiran pengumuman', true, false, v_peng, v_actor);

        -- Keikutsertaan penyedia: apply (+ undangan Beta pada S3) lengkap dengan persyaratan dan pakta.
        v_vendors := CASE sc.no WHEN 1 THEN ARRAY[]::uuid[] WHEN 2 THEN ARRAY[v_alfa, v_gamma] ELSE ARRAY[v_alfa, v_gamma, v_epsilon] END;
        FOREACH v_vend IN ARRAY v_vendors LOOP
            INSERT INTO tender_undangan (tenant_id, paket_id, vendor_id, tender_undangan_sumber, tender_undangan_diundang_pada, created_by, updated_by)
            VALUES (v_instansi, v_paket, v_vend, 'apply', v_t0 + interval '2 days', v_actor, v_actor);
            v_ap := gen_random_uuid();
            INSERT INTO paket_apply (paket_apply_id, tenant_id, paket_id, vendor_id, tender_undangan_id, paket_apply_status, paket_apply_pakta_versi, paket_apply_pakta_pada, created_by, updated_by)
            VALUES (v_ap, v_instansi, v_paket, v_vend, (SELECT tender_undangan_id FROM tender_undangan WHERE paket_id = v_paket AND vendor_id = v_vend), 'diajukan', '2026.1', v_t0 + interval '2 days', v_actor, v_actor);
            FOR v_pers IN SELECT paket_persyaratan_id, nama, urutan FROM paket_persyaratan WHERE paket_id = v_paket AND dipilih ORDER BY urutan LOOP
                INSERT INTO paket_apply_dokumen (tenant_id, paket_apply_id, paket_persyaratan_id, persyaratan_nama, dokumen_jenis, dokumen_nama, vendor_dokumen_id, dokumen_nomor, created_by)
                SELECT v_instansi, v_ap, v_pers.paket_persyaratan_id, v_pers.nama,
                       CASE WHEN vd.vendor_dokumen_id IS NOT NULL AND v_pers.urutan = 1 THEN 'profil' ELSE 'pernyataan' END,
                       CASE WHEN vd.vendor_dokumen_id IS NOT NULL AND v_pers.urutan = 1 THEN vd.vendor_dokumen_jenis ELSE 'Pernyataan penyedia' END,
                       CASE WHEN v_pers.urutan = 1 THEN vd.vendor_dokumen_id END, CASE WHEN v_pers.urutan = 1 THEN vd.vendor_dokumen_nomor END, v_actor
                  FROM (SELECT 1) x LEFT JOIN LATERAL (SELECT * FROM vendor_dokumen WHERE vendor_id = v_vend AND vendor_dokumen_jenis = 'NIB' LIMIT 1) vd ON true;
            END LOOP;
        END LOOP;
        IF sc.no = 3 THEN
            INSERT INTO tender_undangan (tenant_id, paket_id, vendor_id, tender_undangan_sumber, tender_undangan_diundang_pada, created_by, updated_by)
            VALUES (v_instansi, v_paket, v_beta, 'undangan', v_t0 + interval '2 days', v_actor, v_actor);
        END IF;
        INSERT INTO paket_vendor (tenant_id, paket_id, vendor_id, created_by)
          SELECT v_instansi, v_paket, vendor_id, v_actor FROM tender_undangan WHERE paket_id = v_paket;

        -- ── Aanwijzing (S2 berlangsung; S3+ selesai) ──
        IF sc.no >= 2 THEN
            SELECT pt.paket_tahap_id INTO v_pt FROM paket_tahap pt JOIN md_tahap t USING (tahap_id) WHERE pt.paket_id = v_paket AND t.tahap_kode = 'aanwijzing';
            v_aanw := gen_random_uuid();
            INSERT INTO aanwijzing (aanwijzing_id, tenant_id, paket_tahap_id, aanwijzing_nomor, aanwijzing_keterangan, aanwijzing_mulai, aanwijzing_selesai, aanwijzing_jadwal, aanwijzing_metode,
                aanwijzing_lokasi, aanwijzing_pic, aanwijzing_pic_wa, aanwijzing_catatan, aanwijzing_status, created_by, updated_by)
            VALUES (v_aanw, v_instansi, v_pt, 'AANW-2026-09' || lpad(sc.no::text, 2, '0'), 'Penjelasan pekerjaan dan tanya jawab ' || v_it.request_lingkup_item_nama,
                CASE WHEN sc.no = 2 THEN now() - interval '1 hour' ELSE v_t0 + interval '7 days' END,
                CASE WHEN sc.no = 2 THEN now() + interval '3 hours' ELSE v_t0 + interval '7 days 3 hours' END,
                CASE WHEN sc.no = 2 THEN now() - interval '1 hour' ELSE v_t0 + interval '7 days' END, 'online', 'https://meet.dummy.test/aanwijzing-s' || sc.no,
                'Panitia Pengadaan', '0812-0000-1111', 'Data uji', CASE WHEN sc.no = 2 THEN 'berlangsung' ELSE 'selesai' END, v_actor, v_actor);
            INSERT INTO aanwijzing_berkas (tenant_id, aanwijzing_id, aanwijzing_berkas_jenis, aanwijzing_berkas_nama, aanwijzing_berkas_url, created_by, updated_by)
            VALUES (v_instansi, v_aanw, 'materi', 'Materi Penjelasan Pekerjaan', '/storage/seed/lorem-ipsum.pdf', v_actor, v_actor);
            IF sc.no > 2 THEN
                INSERT INTO aanwijzing_berkas (tenant_id, aanwijzing_id, aanwijzing_berkas_jenis, aanwijzing_berkas_nama, aanwijzing_berkas_url, created_by, updated_by)
                VALUES (v_instansi, v_aanw, 'berita_acara', 'Berita Acara Aanwijzing', '/storage/seed/lorem-ipsum.pdf', v_actor, v_actor);
            END IF;
            INSERT INTO aanwijzing_presensi (tenant_id, aanwijzing_id, vendor_id, aanwijzing_presensi_hadir, aanwijzing_presensi_waktu, aanwijzing_presensi_keterangan,
                aanwijzing_presensi_status, aanwijzing_presensi_diverifikasi_oleh, aanwijzing_presensi_diverifikasi_pada, created_by, updated_by)
            SELECT v_instansi, v_aanw, x.vid, true, now() - interval '30 minutes', 'Hadir secara daring',
                   CASE WHEN sc.no = 2 AND x.vid = v_alfa THEN 'menunggu' ELSE 'hadir' END,
                   CASE WHEN sc.no = 2 AND x.vid = v_alfa THEN NULL ELSE v_actor END, CASE WHEN sc.no = 2 AND x.vid = v_alfa THEN NULL ELSE now() - interval '20 minutes' END, v_actor, v_actor
              FROM unnest(v_vendors) AS x(vid);
            INSERT INTO aanwijzing_tanya_jawab (tenant_id, aanwijzing_id, vendor_id, aanwijzing_pertanyaan, aanwijzing_jawaban, aanwijzing_dijawab_oleh, aanwijzing_dijawab_pada,
                aanwijzing_final, aanwijzing_final_pertanyaan, aanwijzing_final_jawaban, created_by, updated_by)
            VALUES (v_instansi, v_aanw, v_alfa, 'Apakah spesifikasi setara dapat diterima?', 'Dapat, selama memenuhi atau melebihi spesifikasi minimal pada KAK.', v_actor, now() - interval '15 minutes',
                    true, 'Apakah spesifikasi setara dapat diterima?', 'Dapat diterima selama memenuhi atau melebihi spesifikasi minimal pada KAK.', v_actor, v_actor);
            INSERT INTO aanwijzing_tanya_jawab (tenant_id, aanwijzing_id, vendor_id, aanwijzing_pertanyaan, aanwijzing_final, created_by, updated_by)
            VALUES (v_instansi, v_aanw, v_gamma, 'Apakah garansi purna jual wajib dilampirkan pada penawaran?', false, v_actor, v_actor);
        END IF;

        -- ── Pemasukan SPH: ronde, penawaran tersegel, pemeriksaan (S3 berjalan; S4+ ditutup & dibuka) ──
        IF sc.no >= 3 AND v_tipe IS NOT NULL THEN
            SELECT pt.paket_tahap_id INTO v_pt FROM paket_tahap pt JOIN md_tahap t USING (tahap_id) WHERE pt.paket_id = v_paket AND t.tahap_kode = 'penawaran_harga';
            v_ronde := gen_random_uuid();
            INSERT INTO bidding_ronde (bidding_ronde_id, tenant_id, paket_tahap_id, bidding_ronde_urutan, bidding_ronde_label, bidding_tipe_ronde_id, bidding_ronde_wajib_dokumen,
                bidding_ronde_wajib_harga, bidding_ronde_ceiling_otomatis, bidding_ronde_wajib_perbaikan_harga, bidding_ronde_mulai, bidding_ronde_selesai, bidding_ronde_status, created_by, updated_by)
            VALUES (v_ronde, v_instansi, v_pt, 1, 'Pemasukan SPH', v_tipe, true, true, false, false, v_t0 + interval '10 days',
                    CASE WHEN sc.no = 3 THEN now() + interval '5 days' ELSE v_t0 + interval '15 days' END, CASE WHEN sc.no = 3 THEN 'ongoing' ELSE 'closed' END, v_actor, v_actor);
            INSERT INTO bidding_ronde_peserta (tenant_id, bidding_ronde_id, vendor_id, bidding_ronde_peserta_status, created_by, updated_by)
              SELECT v_instansi, v_ronde, x, 'included', v_actor, v_actor FROM unnest(ARRAY[v_alfa, v_gamma, v_epsilon]) x;
            FOR v_vend, v_hps IN SELECT x.vid, round(p.paket_hps * x.faktor, 2) FROM paket p, (VALUES (v_alfa, 0.95), (v_gamma, 0.92), (v_epsilon, 0.97)) AS x(vid, faktor) WHERE p.paket_id = v_paket LOOP
                CONTINUE WHEN sc.no = 3 AND v_vend = v_epsilon;   -- S3: Epsilon belum mengirim penawaran
                v_sub := gen_random_uuid();
                INSERT INTO bidding_submission (bidding_submission_id, tenant_id, bidding_ronde_id, vendor_id, bidding_submission_harga, bidding_submission_tkdn, bidding_submission_disegel,
                    bidding_submission_dikirim_pada, created_by, updated_by)
                VALUES (v_sub, v_instansi, v_ronde, v_vend, v_hps, 40, sc.no = 3, v_t0 + interval '12 days', v_actor, v_actor);
                INSERT INTO bidding_submission_dokumen (tenant_id, bidding_submission_id, bidding_submission_dokumen_jenis, bidding_submission_dokumen_url, verifikasi_status, verifikasi_alasan,
                    verifikasi_oleh, verifikasi_pada, created_by, updated_by)
                VALUES (v_instansi, v_sub, 'sph', '/storage/seed/lorem-ipsum.pdf',
                        CASE WHEN sc.no = 3 AND v_vend = v_gamma THEN 'ditolak' WHEN sc.no = 3 AND v_vend = v_alfa THEN 'terverifikasi' WHEN sc.no > 3 THEN 'terverifikasi' ELSE 'menunggu' END,
                        CASE WHEN sc.no = 3 AND v_vend = v_gamma THEN 'Surat penawaran belum ditandatangani.' END,
                        CASE WHEN sc.no > 3 OR v_vend IN (v_alfa, v_gamma) THEN v_actor END, CASE WHEN sc.no > 3 OR v_vend IN (v_alfa, v_gamma) THEN now() END, v_actor, v_actor);
                INSERT INTO penawaran_pemeriksaan (tenant_id, paket_tahap_id, vendor_id, pemeriksaan_status, pemeriksaan_alasan, diperiksa_oleh, diperiksa_pada, created_by, updated_by)
                VALUES (v_instansi, v_pt, v_vend,
                        CASE WHEN sc.no = 3 AND v_vend = v_gamma THEN 'revisi' ELSE 'lengkap' END,
                        CASE WHEN sc.no = 3 AND v_vend = v_gamma THEN 'Mohon unggah ulang surat penawaran yang sudah ditandatangani.' END, v_actor, now(), v_actor, v_actor);
            END LOOP;
        END IF;

        -- ── Evaluasi teknis: S4 draf sebagian; S5+ final + hasil ──
        IF sc.no >= 4 THEN
            INSERT INTO evaluasi_penilaian (tenant_id, paket_id, penilaian_status, penilaian_catatan, difinalkan_oleh, difinalkan_pada, created_by, updated_by)
            VALUES (v_instansi, v_paket, CASE WHEN sc.no = 4 THEN 'draf' ELSE 'final' END, 'Data uji',
                    CASE WHEN sc.no > 4 THEN v_actor END, CASE WHEN sc.no > 4 THEN now() - interval '2 days' END, v_actor, v_actor);
            v_head1 := gen_random_uuid(); v_head2 := gen_random_uuid();
            INSERT INTO evaluasi_penilaian_head (evaluasi_penilaian_head_id, tenant_id, paket_id, penilaian_text, bobot_pct, urutan, created_by) VALUES
                (v_head1, v_instansi, v_paket, 'Kualitas Teknis', 60, 1, v_actor), (v_head2, v_instansi, v_paket, 'Pengalaman', 40, 2, v_actor);
            FOR i IN 1..4 LOOP
                v_sub1[i] := gen_random_uuid();
                INSERT INTO evaluasi_penilaian_sub (evaluasi_penilaian_sub_id, tenant_id, evaluasi_penilaian_head_id, penilaian_text, nilai_ref, urutan, created_by)
                VALUES (v_sub1[i], v_instansi, CASE WHEN i <= 2 THEN v_head1 ELSE v_head2 END,
                        (ARRAY['Kesesuaian spesifikasi', 'Garansi dan layanan purna jual', 'Pengalaman pekerjaan sejenis', 'Referensi pelanggan'])[i], 100, ((i - 1) % 2) + 1, v_actor);
            END LOOP;
            INSERT INTO evaluasi_penilaian_nilai (tenant_id, evaluasi_penilaian_sub_id, vendor_id, nilai, score, created_by, updated_by)
            SELECT v_instansi, v_sub1[k.i], k.vid, k.nilai, round(k.nilai * (CASE WHEN k.i <= 2 THEN 60 ELSE 40 END) / 100.0 / 2, 4), v_actor, v_actor
              FROM (VALUES (v_alfa, 1, 85), (v_alfa, 2, 90), (v_alfa, 3, 80), (v_alfa, 4, 85),
                           (v_gamma, 1, 75), (v_gamma, 2, 80), (v_gamma, 3, 70), (v_gamma, 4, 72),
                           (v_epsilon, 1, 60), (v_epsilon, 2, 65), (v_epsilon, 3, 55), (v_epsilon, 4, 62)) AS k(vid, i, nilai)
             WHERE sc.no > 4 OR k.vid <> v_epsilon;
            IF sc.no > 4 THEN
                INSERT INTO evaluasi_hasil (tenant_id, paket_id, vendor_id, evaluasi_hasil_nilai_akhir, evaluasi_hasil_rank, evaluasi_hasil_detail, evaluasi_hasil_dihitung_pada, created_by, updated_by)
                SELECT v_instansi, v_paket, x.vid, x.total, x.rk, jsonb_build_object('sumber', 'penilaian_teknis', 'total', x.total, 'rank', x.rk), now() - interval '2 days', v_actor, v_actor
                  FROM (VALUES (v_alfa, 85.5, 1), (v_gamma, 74.9, 2), (v_epsilon, 60.9, 3)) AS x(vid, total, rk);
            END IF;
        END IF;

        -- ── Klarifikasi/negosiasi (S5+) ──
        IF sc.no >= 5 THEN
            FOR v_vend, v_hps IN SELECT x.vid, round(p.paket_hps * x.faktor, 2) FROM paket p, (VALUES (v_alfa, 0.95), (v_gamma, 0.92)) AS x(vid, faktor) WHERE p.paket_id = v_paket LOOP
                v_neg := gen_random_uuid();
                INSERT INTO negosiasi (negosiasi_id, tenant_id, paket_id, vendor_id, negosiasi_ronde, negosiasi_penawaran, negosiasi_tawar_balik, negosiasi_harga_akhir, negosiasi_status,
                    negosiasi_status_approval, negosiasi_tanggal_ba, pajak_tipe, created_by, updated_by)
                VALUES (v_neg, v_instansi, v_paket, v_vend, 1, v_hps, round(v_hps * 0.98, 2), round(v_hps * 0.985, 2), 'lanjut', 'approved', v_t0 + interval '24 days', 1, v_actor, v_actor);
                INSERT INTO negosiasi_rincian (tenant_id, negosiasi_id, rincian_nama, rincian_qty, rincian_satuan, rincian_harga_satuan, rincian_subtotal, rincian_urutan, created_by)
                VALUES (v_instansi, v_neg, 'Paket pekerjaan ' || v_it.request_lingkup_item_nama, 1, 'paket', round(v_hps * 0.985, 2), round(v_hps * 0.985, 2), 1, v_actor);
            END LOOP;
        END IF;

        -- ── Penetapan pemenang (S5: Alfa; S6: Gamma) + sanggah (S5) ──
        IF sc.no >= 5 THEN
            v_vend := CASE WHEN sc.no = 5 THEN v_alfa ELSE v_gamma END;
            v_pen := gen_random_uuid();
            INSERT INTO penetapan (penetapan_id, tenant_id, paket_id, vendor_id_pemenang, penetapan_dasar_ranking, penetapan_status, penetapan_tanggal, penetapan_oleh, penetapan_catatan,
                spp_nomor, spp_tanggal, penetap_nama, penetap_jabatan, created_by, updated_by)
            VALUES (v_pen, v_instansi, v_paket, v_vend, '[]'::jsonb, 'ditetapkan', v_t0 + interval '28 days', v_actor, 'Data uji',
                    'SPP/2026/09' || lpad(sc.no::text, 2, '0'), v_t0 + interval '28 days', 'Kepala Pengadaan', 'Kasub Pengadaan', v_actor, v_actor);
        END IF;
        IF sc.no = 5 THEN
            v_sg := gen_random_uuid();
            INSERT INTO sanggah (sanggah_id, tenant_id, paket_id, vendor_id, sanggah_alasan, sanggah_status, created_by, updated_by)
            VALUES (v_sg, v_instansi, v_paket, v_gamma, 'Penilaian pengalaman pekerjaan sejenis dinilai belum memperhitungkan seluruh referensi yang kami lampirkan.', 'diajukan', v_actor, v_actor);
            INSERT INTO sanggah_dokumen (tenant_id, sanggah_id, dokumen_jenis, dokumen_nama, dokumen_nomor, dokumen_url, created_by)
            VALUES (v_instansi, v_sg, 'Bukti Pendukung', 'Daftar Referensi Pekerjaan', 'REF-001', '/storage/seed/lorem-ipsum.pdf', v_actor);
        END IF;

        -- ── Kontrak + PO/SPK (S6, pemenang Gamma) ──
        IF sc.no = 6 THEN
            v_kon := gen_random_uuid();
            INSERT INTO kontrak (kontrak_id, tenant_id, paket_id, vendor_id, kontrak_pola_penutupan, kontrak_nomor, kontrak_nilai, kontrak_mulai, kontrak_selesai, kontrak_status, created_by, updated_by)
            SELECT v_kon, v_instansi, v_paket, v_gamma, 'simple_spk', 'KTR/2026/0906', round(paket_hps * 0.985 * 0.92, 2), current_date, current_date + 120, 'draft', v_actor, v_actor FROM paket WHERE paket_id = v_paket;
            INSERT INTO po_spk (tenant_id, kontrak_id, po_spk_nominal, po_spk_ruang_lingkup, po_spk_termin, po_spk_status, created_by, updated_by)
            SELECT v_instansi, v_kon, round(paket_hps * 0.985 * 0.92, 2), 'Pengadaan ' || v_it.request_lingkup_item_nama || ' sesuai KAK',
                   jsonb_build_array(jsonb_build_object('nama', 'Uang muka', 'persen', 30, 'nominal', round(paket_hps * 0.985 * 0.92 * 0.3, 2), 'keterangan', 'Setelah SPK terbit'),
                                     jsonb_build_object('nama', 'Pelunasan', 'persen', 70, 'nominal', round(paket_hps * 0.985 * 0.92 * 0.7, 2), 'keterangan', 'Setelah serah terima')),
                   'draft', v_actor, v_actor FROM paket WHERE paket_id = v_paket;
            INSERT INTO kontrak_versi (tenant_id, kontrak_id, kontrak_versi_nomor, kontrak_versi_tipe, kontrak_versi_url, kontrak_versi_nama, kontrak_versi_ket, created_by)
            VALUES (v_instansi, v_kon, 1, 'draft', '/storage/seed/lorem-ipsum.pdf', 'Draf SPK', 'Draf awal untuk ditinjau penyedia', v_actor);
        END IF;

        RAISE NOTICE '168: skenario S% (%) → paket % dibuat.', sc.no, sc.progress, v_kode;
    END LOOP;

    RAISE NOTICE '168: seed alur pengadaan dummy selesai (schema %).', v_schema;
END $$;
