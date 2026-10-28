-- =============================================================================
-- 180 — Seed dummy per tahap: paket uji T1–T7 terhubung RUP → Permintaan → ProcReq → Paket → Tahapan → Penyedia
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 120 (akun dummy), 135/140/142 ("Dummy PR n"), 145, 167 (penyedia), 168 (S1–S6), 174/175 (kualifikasi), 177 (lelang), 053 (kontrak)
--
-- Isi:
--   0. Akun baru dummy.legal (grup legal) dan dummy.pemeriksa-bast (grup pemeriksa-bast)
--   0. Metode contoh: "Tender Prakualifikasi" dan "Seleksi Pascakualifikasi" (pemetaan tahap prakualifikasi/pascakualifikasi/reverse_auction)
--   0. Kriteria evaluasi master untuk evaluasi, prakualifikasi, pascakualifikasi
--   1. Paket skenario (tiap paket dibentuk dari item "Dummy PR n" → ProcReq → Paket):
--        T1 Tender Terbatas          — undangan + aanwijzing selesai, Beauty Contest berjalan (sesi, presensi, skor)
--        T2 Tender Prakualifikasi    — Prakualifikasi berjalan (peserta, nilai per kriteria, dokumen)
--        T3 Tender                   — Pemasukan SPH 2 ronde (ronde 1 ditutup, ronde 2 berjalan) + rincian harga + pemeriksaan
--        T4 Seleksi Pascakualifikasi — SPH + pascakualifikasi selesai, reverse auction terjadwal
--        T5 Seleksi Pascakualifikasi — Reverse auction berjalan (bid bertahap)
--        T6 Tender                   — selesai penuh: evaluasi, negosiasi, penetapan, kontrak pola B (PO/SPK, agreement, kick off, BAST disetujui)
--        T7 Pengadaan Langsung       — SPH 1 penyedia, negosiasi, kontrak jalur Legal (handoff dikembalikan)
--   2. Melengkapi S1–S6: rincian harga penawaran (penawaran_rincian)
-- Idempoten: skenario dilewati bila paket "Paket Uji T{n} –" sudah ada; master/akun dicek per kunci. Berkas memakai tautan contoh /storage/seed/lorem-ipsum.pdf.
-- Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/180_seed_dummy_tahap_lengkap.sql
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
    v_hash text; v_actor text; v_pp text; v_kasub text; v_pbast text; v_legal text;
    v_tender uuid; v_terbatas uuid; v_pl uuid; v_prak uuid; v_pasca uuid; v_eval uuid; v_jenis uuid; v_tipe uuid; v_mid uuid;
    sc record; r record; v_req record; v_it record;
    v_kodes text[]; v_cur int; v_n int; i int; rn int; v_nr int; k int;
    v_t0 timestamptz := date_trunc('day', now()) - interval '20 days';
    v_ids uuid[]; v_hps numeric; v_first text; v_nitem int; v_max int; v_nomor text; v_kode text; v_judul text; v_status text;
    v_pr uuid; v_paket uuid; v_pt uuid; v_peng uuid; v_ap uuid; v_vend uuid; v_vendors uuid[]; v_pers record;
    v_aanw uuid; v_sesi uuid; v_ronde uuid; v_sub uuid; v_kual uuid; v_kp uuid; v_lel uuid; v_kon uuid; v_neg uuid;
    v_head1 uuid; v_head2 uuid; v_sub1 uuid[]; v_pen uuid; v_f numeric; v_harga numeric; v_winner uuid; v_nilai numeric;
    v_idx int; v_done boolean; v_now boolean;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    SELECT user_id INTO v_actor FROM fw_users WHERE username = 'dummy.staf-tdr';
    SELECT user_id INTO v_pp FROM fw_users WHERE username = 'dummy.pp';
    SELECT user_id INTO v_kasub FROM fw_users WHERE username = 'dummy.kasub-tdr';
    IF v_actor IS NULL OR v_pp IS NULL OR v_kasub IS NULL THEN RAISE EXCEPTION 'Akun dummy.staf-tdr / dummy.pp / dummy.kasub-tdr tidak ditemukan (seed 120).'; END IF;
    IF NOT EXISTS (SELECT 1 FROM vendor WHERE vendor_id = v_gamma) THEN RAISE EXCEPTION 'Penyedia dummy belum ada. Jalankan 167 terlebih dahulu.'; END IF;
    IF to_regclass(format('%I.kualifikasi', v_schema)) IS NULL OR to_regclass(format('%I.lelang', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel kualifikasi / lelang belum ada. Jalankan 174 dan 177 terlebih dahulu.';
    END IF;

    -- ───────── 0a. Akun legal + pemeriksa BAST ─────────
    SELECT password INTO v_hash FROM fw_users WHERE username = 'integra';
    IF v_hash IS NULL OR v_hash = '' THEN RAISE EXCEPTION 'Akun integra tidak ditemukan / tanpa password.'; END IF;
    FOR r IN SELECT * FROM (VALUES ('legal', 'Staf Legal Dummy', 'legal'), ('pemeriksa-bast', 'Pemeriksa BAST Dummy', 'pemeriksa-bast')) AS t(kunci, nama, grp) LOOP
        INSERT INTO fw_users (user_id, username, password, nama, email, active, isadmin, meta, created_at, updated_at)
        SELECT substr(md5('dummy-a:' || r.kunci) || md5('dummy-b:' || r.kunci), 1, 40), 'dummy.' || r.kunci, v_hash, r.nama, 'dummy.' || r.kunci || '@dummy.test', 1, 0,
               json_build_object('tenant_id', v_config_tenant::text), NOW(), NOW()
         WHERE NOT EXISTS (SELECT 1 FROM fw_users u WHERE u.username = 'dummy.' || r.kunci);
        INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
        SELECT r.grp, u.user_id, NOW(), NOW() FROM fw_users u
         WHERE u.username = 'dummy.' || r.kunci AND EXISTS (SELECT 1 FROM fw_groups WHERE group_id = r.grp)
           AND NOT EXISTS (SELECT 1 FROM fw_group_has_users g WHERE g.group_id = r.grp AND g.user_id = u.user_id);
    END LOOP;
    SELECT user_id INTO v_pbast FROM fw_users WHERE username = 'dummy.pemeriksa-bast';
    SELECT user_id INTO v_legal FROM fw_users WHERE username = 'dummy.legal';

    -- ───────── 0b. Metode contoh + pemetaan tahap ─────────
    SELECT metode_id, evaluasi_metode_id INTO v_tender, v_eval FROM md_metode WHERE instansi_id = v_instansi AND metode_kode = 'tender';
    IF v_tender IS NULL THEN RAISE EXCEPTION 'Metode tender tidak ditemukan.'; END IF;
    INSERT INTO md_metode (instansi_id, metode_kode, metode_nama, metode_deskripsi, metode_urutan, evaluasi_metode_id, created_by)
    SELECT v_instansi, m.kode, m.nama, m.des, m.urut, v_eval, v_actor
      FROM (VALUES ('tender-prakualifikasi', 'Tender Prakualifikasi', 'Tender dengan prakualifikasi sebelum penawaran (metode contoh data uji).', 90),
                   ('seleksi-pascakualifikasi', 'Seleksi Pascakualifikasi', 'Seleksi dengan pascakualifikasi dan reverse auction (metode contoh data uji).', 91)) AS m(kode, nama, des, urut)
     WHERE NOT EXISTS (SELECT 1 FROM md_metode x WHERE x.instansi_id = v_instansi AND x.metode_kode = m.kode);
    SELECT metode_id INTO v_terbatas FROM md_metode WHERE instansi_id = v_instansi AND metode_kode = 'tender-terbatas';
    SELECT metode_id INTO v_pl FROM md_metode WHERE instansi_id = v_instansi AND metode_kode = 'pengadaan-langsung';
    SELECT metode_id INTO v_prak FROM md_metode WHERE instansi_id = v_instansi AND metode_kode = 'tender-prakualifikasi';
    SELECT metode_id INTO v_pasca FROM md_metode WHERE instansi_id = v_instansi AND metode_kode = 'seleksi-pascakualifikasi';
    IF v_terbatas IS NULL OR v_pl IS NULL THEN RAISE EXCEPTION 'Metode tender-terbatas / pengadaan-langsung tidak ditemukan.'; END IF;

    INSERT INTO md_metode_tahap (instansi_id, metode_id, tahap_id, metode_tahap_urutan, metode_tahap_wajib, metode_tahap_tampil_vendor, metode_tahap_default, created_by)
    SELECT v_instansi, k.mid, t.tahap_id, k.urutan, k.wajib, k.vendor, true, v_actor
      FROM (VALUES
        (v_prak, 'pengumuman', 1, true, true), (v_prak, 'prakualifikasi', 2, true, true), (v_prak, 'aanwijzing', 3, true, true), (v_prak, 'penawaran_harga', 4, true, true),
        (v_prak, 'evaluasi', 5, true, false), (v_prak, 'klarifikasi_negosiasi', 6, true, true), (v_prak, 'penetapan_pemenang', 7, true, true),
        (v_prak, 'masa_sanggah', 8, true, true), (v_prak, 'po_spk', 9, true, true), (v_prak, 'kontrak', 10, true, true),
        (v_pasca, 'pengumuman', 1, true, true), (v_pasca, 'aanwijzing', 2, true, true), (v_pasca, 'penawaran_harga', 3, true, true), (v_pasca, 'pascakualifikasi', 4, true, true),
        (v_pasca, 'reverse_auction', 5, true, true), (v_pasca, 'klarifikasi_negosiasi', 6, true, true), (v_pasca, 'penetapan_pemenang', 7, true, true),
        (v_pasca, 'po_spk', 8, true, true), (v_pasca, 'kontrak', 9, true, true)
      ) AS k(mid, kode, urutan, wajib, vendor)
      JOIN md_tahap t ON t.tahap_kode = k.kode
     WHERE k.mid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM md_metode_tahap x WHERE x.instansi_id = v_instansi AND x.metode_id = k.mid AND x.tahap_id = t.tahap_id);

    -- ───────── 0c. Kriteria evaluasi master ─────────
    INSERT INTO md_kriteria_evaluasi (instansi_id, tahap_id, kriteria_nama, kriteria_bobot, kriteria_kategori, created_by)
    SELECT v_instansi, t.tahap_id, c.nama, c.bobot, c.kategori, v_actor
      FROM md_tahap t
      JOIN (VALUES ('Administrasi', 30, 'administrasi'), ('Teknis', 40, 'teknis'), ('Pengalaman', 30, 'pengalaman')) AS c(nama, bobot, kategori) ON true
     WHERE t.tahap_kode IN ('evaluasi', 'prakualifikasi', 'pascakualifikasi')
       AND NOT EXISTS (SELECT 1 FROM md_kriteria_evaluasi x WHERE x.instansi_id = v_instansi AND x.tahap_id = t.tahap_id AND x.kriteria_nama = c.nama);

    SELECT jenis_pengadaan_id INTO v_jenis FROM md_jenis_pengadaan WHERE instansi_id = v_instansi ORDER BY jenis_pengadaan_id LIMIT 1;
    SELECT bidding_tipe_ronde_id INTO v_tipe FROM md_bidding_tipe_ronde WHERE bidding_tipe_ronde_kode = 'harga';

    -- ───────── 1. Skenario paket ─────────
    FOR sc IN
        SELECT * FROM (VALUES
            (1, 1, 'tender-terbatas',         'beauty_contest',  'bc',      ARRAY[v_alfa, v_beta, v_gamma],   v_alfa),
            (2, 2, 'tender-prakualifikasi',   'prakualifikasi',  'pq',      ARRAY[v_alfa, v_gamma, v_epsilon], v_alfa),
            (3, 5, 'tender',                  'penawaran_harga', 'sph2',    ARRAY[v_alfa, v_gamma, v_epsilon], v_alfa),
            (4, 6, 'seleksi-pascakualifikasi','reverse_auction', 'ra_siap', ARRAY[v_alfa, v_gamma, v_epsilon], v_alfa),
            (5, 7, 'seleksi-pascakualifikasi','reverse_auction', 'ra_jalan',ARRAY[v_alfa, v_gamma, v_epsilon], v_alfa),
            (6, 8, 'tender',                  'selesai',         'selesai', ARRAY[v_alfa, v_gamma, v_epsilon], v_alfa),
            (7, 9, 'pengadaan-langsung',      'kontrak',         'legal',   ARRAY[v_alfa],                     v_alfa)
        ) AS s(no, req_n, metode, cur, varian, vendors, winner)
    LOOP
        CONTINUE WHEN EXISTS (SELECT 1 FROM paket WHERE instansi_id = v_instansi AND paket_judul LIKE 'Paket Uji T' || sc.no || ' –%');
        SELECT metode_id INTO v_mid FROM md_metode WHERE instansi_id = v_instansi AND metode_kode = sc.metode;
        CONTINUE WHEN v_mid IS NULL;
        v_vendors := sc.vendors; v_winner := sc.winner;

        -- Urutan tahap metode + posisi sekarang.
        SELECT array_agg(t.tahap_kode ORDER BY mt.metode_tahap_urutan) INTO v_kodes
          FROM md_metode_tahap mt JOIN md_tahap t ON t.tahap_id = mt.tahap_id
         WHERE mt.tenant_id = v_instansi AND mt.metode_id = v_mid AND mt.metode_tahap_default;
        v_cur := CASE WHEN sc.cur = 'selesai' THEN array_length(v_kodes, 1) + 1 ELSE array_position(v_kodes, sc.cur) END;

        -- ProcReq dari item permintaan yang belum dialokasikan ("Dummy PR n"): maksimal 2 item.
        SELECT r2.request_id, r2.organisasi_id, r2.unit_id, r2.request_judul INTO v_req
          FROM request r2 WHERE r2.tenant_id = v_instansi AND r2.request_judul LIKE 'Dummy PR ' || sc.req_n || ' –%' LIMIT 1;
        CONTINUE WHEN v_req.request_id IS NULL;
        SELECT array_agg(x.request_lingkup_item_id), COALESCE(SUM(round(x.qty * x.hs, 2)), 0), count(*), min(x.nama) INTO v_ids, v_hps, v_nitem, v_first
          FROM (SELECT li.request_lingkup_item_id, li.request_lingkup_item_qty AS qty, li.request_lingkup_item_harga_satuan AS hs, li.request_lingkup_item_nama AS nama
                  FROM request_lingkup_item li JOIN request_lingkup l USING (request_lingkup_id)
                 WHERE l.request_id = v_req.request_id
                   AND NOT EXISTS (SELECT 1 FROM proc_req_item_source s WHERE s.request_lingkup_item_id = li.request_lingkup_item_id)
                 ORDER BY li.request_lingkup_item_urutan, li.request_lingkup_item_id LIMIT 2) x;
        CONTINUE WHEN v_nitem = 0;

        SELECT COALESCE(MAX(CAST(substring(proc_req_nomor FROM '[0-9]+$') AS int)), 0) + 1 INTO v_max FROM proc_req WHERE instansi_id = v_instansi AND proc_req_nomor LIKE 'PRQ-2026-%';
        v_nomor := 'PRQ-2026-' || lpad(v_max::text, 4, '0');
        v_judul := 'Dummy ProcReq T' || sc.no || ' – ' || v_first;
        v_pr := gen_random_uuid();

        INSERT INTO proc_req (proc_req_id, tenant_id, proc_req_nomor, proc_req_judul, proc_req_deskripsi, proc_req_pola, proc_req_status,
            organisasi_id, unit_id, tahun_anggaran, kategori, metode_id, jenis_pengadaan_id, jenis_kontrak, lokasi, sumber_anggaran,
            kode_anggaran, pagu, hps, tkdn, kbli, tgl_mulai, tgl_selesai, created_by, updated_by, approved_by)
        VALUES (v_pr, v_instansi, v_nomor, v_judul, 'Data uji skenario T' || sc.no || ': dibentuk dari ' || v_req.request_judul, 'pemecahan', 'disetujui',
            v_req.organisasi_id, v_req.unit_id, 2026, 'Barang', v_mid, v_jenis, 'lumsum', 'Kantor Pusat', 'RKAP 2026',
            'RKAP-2026-T' || lpad(sc.no::text, 3, '0'), v_hps, v_hps, 40, ARRAY['62011'], v_t0::date, (v_t0 + interval '90 days')::date, v_actor, v_actor, v_actor);
        FOR v_it IN SELECT * FROM request_lingkup_item WHERE request_lingkup_item_id = ANY(v_ids) ORDER BY request_lingkup_item_urutan, request_lingkup_item_id LOOP
            v_nilai := round(v_it.request_lingkup_item_qty * v_it.request_lingkup_item_harga_satuan, 2);
            INSERT INTO proc_req_item (proc_req_item_id, tenant_id, proc_req_id, nama, qty, satuan, harga_satuan, subtotal, urutan, created_by, updated_by)
            VALUES (gen_random_uuid(), v_instansi, v_pr, v_it.request_lingkup_item_nama, v_it.request_lingkup_item_qty, v_it.request_lingkup_item_satuan,
                    v_it.request_lingkup_item_harga_satuan, v_nilai, COALESCE(v_it.request_lingkup_item_urutan, 1), v_actor, v_actor);
            INSERT INTO proc_req_item_source (tenant_id, proc_req_item_id, request_lingkup_item_id, qty_alokasi, nilai_alokasi, created_by)
            SELECT v_instansi, pi.proc_req_item_id, v_it.request_lingkup_item_id, v_it.request_lingkup_item_qty, v_nilai, v_actor
              FROM proc_req_item pi WHERE pi.proc_req_id = v_pr AND pi.nama = v_it.request_lingkup_item_nama ORDER BY pi.created_at DESC LIMIT 1;
        END LOOP;
        INSERT INTO proc_req_tahap (tenant_id, proc_req_id, tahap_id, urutan, mulai, selesai, wajib, created_by)
        SELECT v_instansi, v_pr, mt.tahap_id, mt.metode_tahap_urutan, v_t0 + ((mt.metode_tahap_urutan - 1) * interval '5 days'),
               v_t0 + (mt.metode_tahap_urutan * interval '5 days') - interval '1 second', mt.metode_tahap_wajib, v_actor
          FROM md_metode_tahap mt WHERE mt.tenant_id = v_instansi AND mt.metode_id = v_mid AND mt.metode_tahap_default;
        INSERT INTO proc_req_persyaratan (tenant_id, proc_req_id, nama, wajib, dipilih, urutan, created_by) VALUES
            (v_instansi, v_pr, 'NIB / Izin Usaha', true, true, 1, v_actor), (v_instansi, v_pr, 'NPWP', true, true, 2, v_actor),
            (v_instansi, v_pr, 'Surat Penawaran', true, true, 3, v_actor), (v_instansi, v_pr, 'Brosur / Katalog Produk', false, true, 4, v_actor);
        INSERT INTO proc_req_tim (tenant_id, proc_req_id, user_id, peran, created_by) VALUES (v_instansi, v_pr, v_actor, 'pengadaan', v_actor);
        INSERT INTO proc_req_status_history (tenant_id, proc_req_id, status_dari, status_ke, user_id, catatan) VALUES
            (v_instansi, v_pr, NULL, 'draft', v_actor, 'Data uji'), (v_instansi, v_pr, 'draft', 'disetujui', v_actor, 'Data uji: disetujui');

        -- Paket dari ProcReq.
        v_status := CASE WHEN sc.cur = 'selesai' THEN 'selesai' ELSE 'berjalan' END;
        SELECT COALESCE(MAX(CAST(substring(paket_kode FROM '[0-9]+$') AS int)), 0) + 1 INTO v_max FROM paket WHERE instansi_id = v_instansi AND paket_kode LIKE 'PKT-2026-%';
        v_kode := 'PKT-2026-' || lpad(v_max::text, 4, '0');
        v_paket := gen_random_uuid();
        INSERT INTO paket (paket_id, tenant_id, paket_kode, metode_id, evaluasi_metode_id, paket_pic_user_id, paket_judul, paket_deskripsi, paket_hps, paket_pagu,
            paket_tkdn, paket_status, organisasi_id, unit_id, tahun_anggaran, jenis_pengadaan_id, kategori, jenis_kontrak, lokasi, sumber_anggaran, kode_anggaran, created_by, updated_by)
        VALUES (v_paket, v_instansi, v_kode, v_mid, v_eval, v_actor, 'Paket Uji T' || sc.no || ' – ' || v_first,
            'Data uji skenario T' || sc.no || ' (' || sc.varian || ', metode ' || sc.metode || '), dibentuk dari Procurement Request ' || v_nomor, v_hps, v_hps, 40, v_status,
            v_req.organisasi_id, v_req.unit_id, 2026, v_jenis, 'Barang', 'lumsum', 'Kantor Pusat', 'RKAP 2026', 'RKAP-2026-T' || lpad(sc.no::text, 3, '0'), v_actor, v_actor);
        INSERT INTO paket_detail (paket_id, tenant_id, paket_tanggal_mulai, paket_tanggal_selesai, paket_tanggal_publish, paket_kbli, created_by, updated_by)
        VALUES (v_paket, v_instansi, v_t0::date, (v_t0 + interval '90 days')::date, v_t0 + interval '1 day', ARRAY['62011'], v_actor, v_actor);
        INSERT INTO paket_proc_req (tenant_id, paket_id, proc_req_id, aktif, created_by) VALUES (v_instansi, v_paket, v_pr, true, v_actor);
        UPDATE proc_req SET proc_req_status = 'menjadi_paket', updated_by = v_actor, updated_at = now() WHERE proc_req_id = v_pr;
        INSERT INTO proc_req_status_history (tenant_id, proc_req_id, status_dari, status_ke, user_id, catatan) VALUES (v_instansi, v_pr, 'disetujui', 'menjadi_paket', v_actor, 'Menjadi paket ' || v_kode);
        INSERT INTO paket_item (tenant_id, paket_id, proc_req_item_id, nama, spesifikasi, qty, satuan, harga_satuan, subtotal, urutan, created_by)
          SELECT v_instansi, v_paket, i.proc_req_item_id, i.nama, i.spesifikasi, i.qty, i.satuan, i.harga_satuan, i.subtotal, i.urutan, v_actor FROM proc_req_item i WHERE i.proc_req_id = v_pr;
        INSERT INTO paket_persyaratan (tenant_id, paket_id, nama, wajib, dipilih, keterangan, urutan, created_by)
          SELECT v_instansi, v_paket, s.nama, s.wajib, s.dipilih, NULL, s.urutan, v_actor FROM proc_req_persyaratan s WHERE s.proc_req_id = v_pr;
        INSERT INTO paket_tim (tenant_id, paket_id, user_id, peran, created_by) SELECT v_instansi, v_paket, user_id, peran, v_actor FROM proc_req_tim WHERE proc_req_id = v_pr;
        INSERT INTO paket_tim (tenant_id, paket_id, user_id, peran, created_by) VALUES (v_instansi, v_paket, v_pp, 'pengadaan', v_actor);
        INSERT INTO paket_status_history (tenant_id, paket_id, status_dari, status_ke, user_id, catatan) VALUES
            (v_instansi, v_paket, NULL, 'draft', v_actor, 'Dibentuk dari Procurement Request (data uji)'),
            (v_instansi, v_paket, 'draft', 'published', v_actor, 'Diumumkan (data uji)'),
            (v_instansi, v_paket, 'published', 'berjalan', v_actor, 'Data uji');
        IF v_status = 'selesai' THEN
            INSERT INTO paket_status_history (tenant_id, paket_id, status_dari, status_ke, user_id, catatan) VALUES (v_instansi, v_paket, 'berjalan', 'selesai', v_pbast, 'BAST disetujui (data uji)');
        END IF;

        -- Tahapan: sebelum posisi sekarang = selesai (beauty contest yang tidak dikerjakan = dilewati), posisi sekarang = berjalan, sisanya menunggu.
        FOR i IN 1..array_length(v_kodes, 1) LOOP
            INSERT INTO paket_tahap (paket_tahap_id, tenant_id, paket_id, tahap_id, paket_tahap_urutan, paket_tahap_status, paket_tahap_dibuka_pada, paket_tahap_ditutup_pada,
                paket_tahap_mulai, paket_tahap_selesai, paket_tahap_wajib, created_by, updated_by)
            SELECT gen_random_uuid(), v_instansi, v_paket, t.tahap_id, t.urutan,
                   CASE WHEN i < v_cur THEN CASE WHEN v_kodes[i] = 'beauty_contest' AND sc.cur <> 'beauty_contest' AND sc.metode <> 'tender-terbatas' THEN 'skipped' ELSE 'closed' END
                        WHEN i = v_cur THEN 'ongoing' ELSE 'pending' END,
                   CASE WHEN i <= v_cur AND NOT (i < v_cur AND v_kodes[i] = 'beauty_contest' AND sc.metode <> 'tender-terbatas') THEN t.mulai END,
                   CASE WHEN i < v_cur AND NOT (v_kodes[i] = 'beauty_contest' AND sc.metode <> 'tender-terbatas') THEN t.selesai END,
                   t.mulai, t.selesai, t.wajib, v_actor, v_actor
              FROM proc_req_tahap t JOIN md_tahap mt ON mt.tahap_id = t.tahap_id
             WHERE t.proc_req_id = v_pr AND mt.tahap_kode = v_kodes[i];
        END LOOP;

        -- ── Pengumuman resmi + dokumen paket (hanya metode yang punya tahap pengumuman) ──
        IF array_position(v_kodes, 'pengumuman') IS NOT NULL THEN
            SELECT pt.paket_tahap_id INTO v_pt FROM paket_tahap pt JOIN md_tahap t USING (tahap_id) WHERE pt.paket_id = v_paket AND t.tahap_kode = 'pengumuman';
            v_peng := gen_random_uuid();
            INSERT INTO paket_pengumuman (paket_pengumuman_id, tenant_id, paket_id, paket_tahap_id, pengumuman_nomor, pengumuman_judul, pengumuman_uraian, pengumuman_mulai,
                pengumuman_batas_akhir, pengumuman_kontak_nama, pengumuman_kontak_email, pengumuman_kontak_telp, pengumuman_status, pengumuman_revisi,
                pengumuman_diterbitkan_pada, pengumuman_diterbitkan_oleh, created_by, updated_by)
            VALUES (v_peng, v_instansi, v_paket, v_pt, 'PENG-2026-10T' || lpad(sc.no::text, 2, '0'), 'Pengumuman ' || v_first,
                'Panitia mengundang penyedia yang memenuhi syarat untuk mengikuti pengadaan ' || v_first || '. Penawaran disampaikan melalui aplikasi sesuai jadwal tahapan.',
                v_t0 + interval '1 day', v_t0 + interval '6 days', 'Panitia Pengadaan', 'pengadaan@dummy.test', '021-555-0100', 'diterbitkan', 0, v_t0 + interval '1 day', v_actor, v_actor, v_actor);
        END IF;
        INSERT INTO paket_dokumen (tenant_id, paket_id, paket_dokumen_jenis, paket_dokumen_versi, paket_dokumen_nama, paket_dokumen_label, paket_dokumen_publik, paket_dokumen_rahasia, created_by)
        VALUES (v_instansi, v_paket, 'tor_kak', 1, 'KAK ' || v_first, 'Kerangka Acuan Kerja', true, false, v_actor);
        INSERT INTO paket_dokumen (tenant_id, paket_id, paket_dokumen_jenis, paket_dokumen_versi, paket_dokumen_nama, paket_dokumen_rahasia, paket_dokumen_publik, created_by)
        VALUES (v_instansi, v_paket, 'hps', 1, 'HPS ' || v_first, true, false, v_actor);

        -- ── Keikutsertaan: undangan (tender terbatas / pengadaan langsung) atau apply terbuka; apply lengkap dengan persyaratan + pakta ──
        FOREACH v_vend IN ARRAY v_vendors LOOP
            INSERT INTO tender_undangan (tenant_id, paket_id, vendor_id, tender_undangan_sumber, tender_undangan_diundang_pada, created_by, updated_by)
            VALUES (v_instansi, v_paket, v_vend,
                    CASE WHEN sc.metode IN ('tender-terbatas', 'pengadaan-langsung') THEN 'undangan' ELSE 'apply' END, v_t0 + interval '2 days', v_actor, v_actor);
            CONTINUE WHEN sc.metode = 'pengadaan-langsung';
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
        INSERT INTO paket_vendor (tenant_id, paket_id, vendor_id, created_by)
          SELECT v_instansi, v_paket, vendor_id, v_actor FROM tender_undangan WHERE paket_id = v_paket;

        -- ── Aanwijzing (selesai bila tahapnya sudah lewat, berlangsung bila sedang berjalan) ──
        v_idx := array_position(v_kodes, 'aanwijzing');
        IF v_idx IS NOT NULL AND v_idx <= v_cur THEN
            v_done := v_idx < v_cur;
            SELECT pt.paket_tahap_id INTO v_pt FROM paket_tahap pt JOIN md_tahap t USING (tahap_id) WHERE pt.paket_id = v_paket AND t.tahap_kode = 'aanwijzing';
            v_aanw := gen_random_uuid();
            INSERT INTO aanwijzing (aanwijzing_id, tenant_id, paket_tahap_id, aanwijzing_nomor, aanwijzing_keterangan, aanwijzing_mulai, aanwijzing_selesai, aanwijzing_jadwal, aanwijzing_metode,
                aanwijzing_lokasi, aanwijzing_pic, aanwijzing_pic_wa, aanwijzing_catatan, aanwijzing_status, created_by, updated_by)
            VALUES (v_aanw, v_instansi, v_pt, 'AANW-2026-10T' || lpad(sc.no::text, 2, '0'), 'Penjelasan pekerjaan dan tanya jawab ' || v_first,
                v_t0 + interval '7 days', v_t0 + interval '7 days 3 hours', v_t0 + interval '7 days', 'online', 'https://meet.dummy.test/aanwijzing-t' || sc.no,
                'Panitia Pengadaan', '0812-0000-1111', 'Data uji', CASE WHEN v_done THEN 'selesai' ELSE 'berlangsung' END, v_actor, v_actor);
            INSERT INTO aanwijzing_berkas (tenant_id, aanwijzing_id, aanwijzing_berkas_jenis, aanwijzing_berkas_nama, aanwijzing_berkas_url, created_by, updated_by)
            VALUES (v_instansi, v_aanw, 'materi', 'Materi Penjelasan Pekerjaan', '/storage/seed/lorem-ipsum.pdf', v_actor, v_actor);
            IF v_done THEN
                INSERT INTO aanwijzing_berkas (tenant_id, aanwijzing_id, aanwijzing_berkas_jenis, aanwijzing_berkas_nama, aanwijzing_berkas_url, created_by, updated_by)
                VALUES (v_instansi, v_aanw, 'berita_acara', 'Berita Acara Aanwijzing', '/storage/seed/lorem-ipsum.pdf', v_actor, v_actor);
            END IF;
            INSERT INTO aanwijzing_presensi (tenant_id, aanwijzing_id, vendor_id, aanwijzing_presensi_hadir, aanwijzing_presensi_waktu, aanwijzing_presensi_keterangan,
                aanwijzing_presensi_status, aanwijzing_presensi_diverifikasi_oleh, aanwijzing_presensi_diverifikasi_pada, created_by, updated_by)
            SELECT v_instansi, v_aanw, x.vid, true, v_t0 + interval '7 days 10 minutes', 'Hadir secara daring', 'hadir', v_actor, v_t0 + interval '7 days 20 minutes', v_actor, v_actor
              FROM unnest(v_vendors) AS x(vid);
            INSERT INTO aanwijzing_tanya_jawab (tenant_id, aanwijzing_id, vendor_id, aanwijzing_pertanyaan, aanwijzing_jawaban, aanwijzing_dijawab_oleh, aanwijzing_dijawab_pada,
                aanwijzing_final, aanwijzing_final_pertanyaan, aanwijzing_final_jawaban, created_by, updated_by)
            VALUES (v_instansi, v_aanw, v_vendors[1], 'Apakah spesifikasi setara dapat diterima?', 'Dapat, selama memenuhi atau melebihi spesifikasi minimal pada KAK.', v_actor, v_t0 + interval '7 days 30 minutes',
                    true, 'Apakah spesifikasi setara dapat diterima?', 'Dapat diterima selama memenuhi atau melebihi spesifikasi minimal pada KAK.', v_actor, v_actor);
        END IF;

        -- ── Beauty contest (T1): sesi berlangsung, presensi, skor sebagian ──
        v_idx := array_position(v_kodes, 'beauty_contest');
        IF sc.cur = 'beauty_contest' AND v_idx = v_cur THEN
            SELECT pt.paket_tahap_id INTO v_pt FROM paket_tahap pt JOIN md_tahap t USING (tahap_id) WHERE pt.paket_id = v_paket AND t.tahap_kode = 'beauty_contest';
            v_sesi := gen_random_uuid();
            INSERT INTO beauty_contest_sesi (beauty_contest_sesi_id, tenant_id, paket_tahap_id, sesi_nomor, sesi_keterangan, sesi_mulai, sesi_selesai, sesi_metode, sesi_lokasi, sesi_pic, sesi_pic_wa,
                sesi_catatan, sesi_status, created_by, updated_by)
            VALUES (v_sesi, v_instansi, v_pt, 'BC-2026-10T' || lpad(sc.no::text, 2, '0'), 'Presentasi penyedia ' || v_first, now() - interval '1 hour', now() + interval '4 hours', 'online',
                'https://meet.dummy.test/beauty-t' || sc.no, 'Panitia Pengadaan', '0812-0000-1111', 'Data uji', 'berlangsung', v_actor, v_actor);
            INSERT INTO beauty_contest_berkas (tenant_id, beauty_contest_sesi_id, berkas_jenis, berkas_nama, berkas_url, created_by, updated_by)
            VALUES (v_instansi, v_sesi, 'materi', 'Tata Tertib Presentasi', '/storage/seed/lorem-ipsum.pdf', v_actor, v_actor);
            INSERT INTO beauty_contest (tenant_id, paket_tahap_id, vendor_id, beauty_contest_jadwal, beauty_contest_skor, beauty_contest_catatan, beauty_contest_presensi_waktu,
                beauty_contest_presensi_keterangan, beauty_contest_presensi_status, beauty_contest_diverifikasi_oleh, beauty_contest_diverifikasi_pada, created_by, updated_by)
            SELECT v_instansi, v_pt, x.vid, now() - interval '1 hour' + (x.urut * interval '30 minutes'), x.skor, x.catatan,
                   CASE WHEN x.hadir THEN now() - interval '50 minutes' END, CASE WHEN x.hadir THEN 'Hadir secara daring' END,
                   CASE WHEN x.hadir THEN 'hadir' ELSE 'menunggu' END, CASE WHEN x.hadir THEN v_actor END, CASE WHEN x.hadir THEN now() - interval '45 minutes' END, v_actor, v_actor
              FROM (VALUES (v_alfa, 0, 88, 'Presentasi runtut dan lengkap.', true), (v_beta, 1, 81, 'Perlu penjelasan jadwal pelaksanaan.', true), (v_gamma, 2, NULL, NULL, false)) AS x(vid, urut, skor, catatan, hadir);
        END IF;

        -- ── Prakualifikasi / pascakualifikasi ──
        FOREACH k IN ARRAY ARRAY[array_position(v_kodes, 'prakualifikasi'), array_position(v_kodes, 'pascakualifikasi')] LOOP
            CONTINUE WHEN k IS NULL OR k > v_cur;
            v_done := k < v_cur;
            SELECT pt.paket_tahap_id INTO v_pt FROM paket_tahap pt JOIN md_tahap t USING (tahap_id) WHERE pt.paket_id = v_paket AND t.tahap_kode = v_kodes[k];
            v_kual := gen_random_uuid();
            INSERT INTO kualifikasi (kualifikasi_id, tenant_id, paket_tahap_id, kualifikasi_nomor, kualifikasi_passing_grade, kualifikasi_mulai, kualifikasi_selesai, kualifikasi_catatan,
                kualifikasi_status, created_by, updated_by, approved_by)
            VALUES (v_kual, v_instansi, v_pt, CASE WHEN v_kodes[k] = 'prakualifikasi' THEN 'PQ-2026-10T' ELSE 'PSQ-2026-10T' END || lpad(sc.no::text, 2, '0'), 70,
                    v_t0 + interval '3 days', CASE WHEN v_done THEN v_t0 + interval '9 days' ELSE now() + interval '4 days' END, 'Data uji', CASE WHEN v_done THEN 'selesai' ELSE 'berjalan' END,
                    v_actor, v_actor, CASE WHEN v_done THEN v_kasub END);
            FOR r IN SELECT * FROM (VALUES (v_alfa, 1, 88.0, 'lolos'), (v_gamma, 2, 76.0, 'lolos'), (v_epsilon, 3, 55.0, 'gugur')) AS x(vid, urut, skor, hasil) LOOP
                CONTINUE WHEN NOT (r.vid = ANY (v_vendors));
                v_kp := gen_random_uuid();
                INSERT INTO kualifikasi_peserta (kualifikasi_peserta_id, tenant_id, kualifikasi_id, vendor_id, kualifikasi_peserta_skor, kualifikasi_peserta_hasil, kualifikasi_peserta_alasan,
                    kualifikasi_peserta_catatan, kualifikasi_peserta_dinilai_oleh, kualifikasi_peserta_dinilai_pada, kualifikasi_peserta_diputuskan_oleh, kualifikasi_peserta_diputuskan_pada, created_by, updated_by)
                VALUES (v_kp, v_instansi, v_kual, r.vid,
                        CASE WHEN v_done OR r.urut = 1 OR r.urut = 2 THEN r.skor END,
                        CASE WHEN v_done OR r.urut = 1 THEN r.hasil ELSE 'menunggu' END,
                        CASE WHEN (v_done OR r.urut = 1) AND r.hasil = 'gugur' THEN 'Skor di bawah batas kelulusan.' END, 'Data uji',
                        CASE WHEN v_done OR r.urut <= 2 THEN v_actor END, CASE WHEN v_done OR r.urut <= 2 THEN now() - interval '1 day' END,
                        CASE WHEN v_done OR r.urut = 1 THEN v_kasub END, CASE WHEN v_done OR r.urut = 1 THEN now() - interval '12 hours' END, v_actor, v_actor);
                IF v_done OR r.urut <= 2 THEN
                    INSERT INTO kualifikasi_nilai (tenant_id, kualifikasi_peserta_id, kriteria_evaluasi_id, kualifikasi_nilai_kriteria_nama, kualifikasi_nilai_kriteria_bobot, kualifikasi_nilai_angka, kualifikasi_nilai_catatan, created_by, updated_by)
                    SELECT v_instansi, v_kp, c.kriteria_evaluasi_id, c.kriteria_nama, c.kriteria_bobot, LEAST(100, GREATEST(0, r.skor + (CASE c.kriteria_nama WHEN 'Administrasi' THEN 4 WHEN 'Teknis' THEN -2 ELSE 0 END))), NULL, v_actor, v_actor
                      FROM md_kriteria_evaluasi c JOIN md_tahap t ON t.tahap_id = c.tahap_id WHERE c.tenant_id = v_instansi AND t.tahap_kode = v_kodes[k];
                END IF;
                INSERT INTO kualifikasi_dokumen (tenant_id, kualifikasi_id, vendor_id, kualifikasi_dokumen_jenis, kualifikasi_dokumen_nama, kualifikasi_dokumen_url, created_by, updated_by)
                VALUES (v_instansi, v_kual, r.vid, 'administrasi', 'Dokumen Kualifikasi Administrasi', '/storage/seed/lorem-ipsum.pdf', v_actor, v_actor),
                       (v_instansi, v_kual, r.vid, 'teknis', 'Dokumen Kualifikasi Teknis', '/storage/seed/lorem-ipsum.pdf', v_actor, v_actor);
            END LOOP;
        END LOOP;

        -- ── Pemasukan SPH: ronde, penawaran tersegel/terbuka, rincian harga, pemeriksaan ──
        v_idx := array_position(v_kodes, 'penawaran_harga');
        IF v_idx IS NOT NULL AND v_idx <= v_cur AND v_tipe IS NOT NULL THEN
            SELECT pt.paket_tahap_id INTO v_pt FROM paket_tahap pt JOIN md_tahap t USING (tahap_id) WHERE pt.paket_id = v_paket AND t.tahap_kode = 'penawaran_harga';
            v_nr := CASE WHEN sc.varian = 'sph2' THEN 2 ELSE 1 END;
            FOR rn IN 1..v_nr LOOP
                v_now := (v_idx = v_cur AND rn = v_nr);   -- ronde terakhir pada tahap berjalan = masih dibuka
                v_ronde := gen_random_uuid();
                INSERT INTO bidding_ronde (bidding_ronde_id, tenant_id, paket_tahap_id, bidding_ronde_urutan, bidding_ronde_label, bidding_tipe_ronde_id, bidding_ronde_wajib_dokumen,
                    bidding_ronde_wajib_harga, bidding_ronde_ceiling_otomatis, bidding_ronde_wajib_perbaikan_harga, bidding_ronde_mulai, bidding_ronde_selesai, bidding_ronde_status, created_by, updated_by)
                VALUES (v_ronde, v_instansi, v_pt, rn, CASE WHEN v_nr = 1 THEN 'Pemasukan SPH' ELSE 'Ronde ' || rn END, v_tipe, true, true, false, rn > 1,
                        CASE WHEN v_now THEN now() - interval '1 day' ELSE v_t0 + ((9 + rn * 3) * interval '1 day') END,
                        CASE WHEN v_now THEN now() + interval '5 days' ELSE v_t0 + ((12 + rn * 3) * interval '1 day') END, CASE WHEN v_now THEN 'ongoing' ELSE 'closed' END, v_actor, v_actor);
                INSERT INTO bidding_ronde_peserta (tenant_id, bidding_ronde_id, vendor_id, bidding_ronde_peserta_status, created_by, updated_by)
                  SELECT v_instansi, v_ronde, x, 'included', v_actor, v_actor FROM unnest(v_vendors) x;
                FOR r IN SELECT * FROM (VALUES (v_alfa, 0.95), (v_gamma, 0.92), (v_epsilon, 0.97)) AS x(vid, faktor) LOOP
                    CONTINUE WHEN NOT (r.vid = ANY (v_vendors));
                    CONTINUE WHEN rn = 2 AND r.vid = v_epsilon;   -- ronde 2: Epsilon belum mengirim
                    v_f := r.faktor - CASE WHEN rn = 2 THEN 0.02 ELSE 0 END;
                    v_sub := gen_random_uuid();
                    SELECT COALESCE(SUM(round(qty * round(harga_satuan * v_f, 2), 2)), 0) INTO v_harga FROM paket_item WHERE paket_id = v_paket;
                    INSERT INTO bidding_submission (bidding_submission_id, tenant_id, bidding_ronde_id, vendor_id, bidding_submission_harga, bidding_submission_tkdn, bidding_submission_disegel,
                        bidding_submission_dikirim_pada, created_by, updated_by)
                    VALUES (v_sub, v_instansi, v_ronde, r.vid, v_harga, 40, v_now, CASE WHEN v_now THEN now() - interval '6 hours' ELSE v_t0 + ((10 + rn * 3) * interval '1 day') END, v_actor, v_actor);
                    INSERT INTO penawaran_rincian (tenant_id, bidding_submission_id, paket_item_id, rincian_nama, rincian_spesifikasi, rincian_wilayah, rincian_qty, rincian_satuan,
                        rincian_harga_satuan, rincian_subtotal, rincian_urutan, created_by)
                    SELECT v_instansi, v_sub, pi.paket_item_id, pi.nama, pi.spesifikasi, 'Nasional', pi.qty, pi.satuan, round(pi.harga_satuan * v_f, 2), round(pi.qty * round(pi.harga_satuan * v_f, 2), 2), pi.urutan, v_actor
                      FROM paket_item pi WHERE pi.paket_id = v_paket;
                    INSERT INTO bidding_submission_dokumen (tenant_id, bidding_submission_id, bidding_submission_dokumen_jenis, bidding_submission_dokumen_url, verifikasi_status, verifikasi_alasan,
                        verifikasi_oleh, verifikasi_pada, created_by, updated_by)
                    VALUES (v_instansi, v_sub, 'sph', '/storage/seed/lorem-ipsum.pdf',
                            CASE WHEN v_now AND r.vid = v_gamma THEN 'ditolak' WHEN v_now AND r.vid = v_alfa THEN 'terverifikasi' WHEN v_now THEN 'menunggu' ELSE 'terverifikasi' END,
                            CASE WHEN v_now AND r.vid = v_gamma THEN 'Surat penawaran belum ditandatangani.' END,
                            CASE WHEN NOT v_now OR r.vid IN (v_alfa, v_gamma) THEN v_actor END, CASE WHEN NOT v_now OR r.vid IN (v_alfa, v_gamma) THEN now() END, v_actor, v_actor);
                END LOOP;
            END LOOP;
            INSERT INTO penawaran_pemeriksaan (tenant_id, paket_tahap_id, vendor_id, pemeriksaan_status, pemeriksaan_alasan, diperiksa_oleh, diperiksa_pada, created_by, updated_by)
            SELECT v_instansi, v_pt, x, CASE WHEN sc.varian = 'sph2' AND x = v_gamma THEN 'revisi' ELSE 'lengkap' END,
                   CASE WHEN sc.varian = 'sph2' AND x = v_gamma THEN 'Mohon unggah ulang surat penawaran yang sudah ditandatangani.' END, v_actor, now(), v_actor, v_actor
              FROM unnest(v_vendors) x;
        END IF;

        -- ── Evaluasi teknis (hanya bila tahapnya sudah selesai: T6) ──
        v_idx := array_position(v_kodes, 'evaluasi');
        IF v_idx IS NOT NULL AND v_idx < v_cur THEN
            INSERT INTO evaluasi_penilaian (tenant_id, paket_id, penilaian_status, penilaian_catatan, difinalkan_oleh, difinalkan_pada, created_by, updated_by)
            VALUES (v_instansi, v_paket, 'final', 'Data uji', v_kasub, now() - interval '10 days', v_actor, v_actor);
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
            SELECT v_instansi, v_sub1[k2.i], k2.vid, k2.nilai, round(k2.nilai * (CASE WHEN k2.i <= 2 THEN 60 ELSE 40 END) / 100.0 / 2, 4), v_actor, v_actor
              FROM (VALUES (v_alfa, 1, 85), (v_alfa, 2, 90), (v_alfa, 3, 80), (v_alfa, 4, 85),
                           (v_gamma, 1, 75), (v_gamma, 2, 80), (v_gamma, 3, 70), (v_gamma, 4, 72),
                           (v_epsilon, 1, 60), (v_epsilon, 2, 65), (v_epsilon, 3, 55), (v_epsilon, 4, 62)) AS k2(vid, i, nilai);
            INSERT INTO evaluasi_hasil (tenant_id, paket_id, vendor_id, evaluasi_hasil_nilai_akhir, evaluasi_hasil_rank, evaluasi_hasil_detail, evaluasi_hasil_dihitung_pada, created_by, updated_by)
            SELECT v_instansi, v_paket, x.vid, x.total, x.rk, jsonb_build_object('sumber', 'penilaian_teknis', 'total', x.total, 'rank', x.rk), now() - interval '10 days', v_actor, v_actor
              FROM (VALUES (v_alfa, 85.5, 1), (v_gamma, 74.9, 2), (v_epsilon, 60.9, 3)) AS x(vid, total, rk);
        END IF;

        -- ── Reverse auction (T4 terjadwal, T5 berjalan dengan bid bertahap) ──
        v_idx := array_position(v_kodes, 'reverse_auction');
        IF v_idx IS NOT NULL AND v_idx <= v_cur THEN
            SELECT pt.paket_tahap_id INTO v_pt FROM paket_tahap pt JOIN md_tahap t USING (tahap_id) WHERE pt.paket_id = v_paket AND t.tahap_kode = 'reverse_auction';
            v_lel := gen_random_uuid();
            INSERT INTO lelang (lelang_id, tenant_id, paket_tahap_id, lelang_format, lelang_harga_pembuka, lelang_harga_reserve, lelang_penurunan_tipe, lelang_penurunan_minimal,
                lelang_mulai, lelang_selesai_terjadwal, lelang_perpanjangan_menit, lelang_mode_visibilitas, lelang_status, created_by, updated_by)
            VALUES (v_lel, v_instansi, v_pt, 'english', round(v_hps * 0.97, 2), round(v_hps * 0.85, 2), 'nominal', round(v_hps * 0.005, 2),
                    CASE WHEN sc.varian = 'ra_jalan' THEN now() - interval '2 hours' ELSE now() + interval '2 days' END,
                    CASE WHEN sc.varian = 'ra_jalan' THEN now() + interval '3 hours' ELSE now() + interval '2 days 4 hours' END, 5, 'harga_penuh',
                    CASE WHEN sc.varian = 'ra_jalan' THEN 'ongoing' ELSE 'scheduled' END, v_actor, v_actor);
            IF sc.varian = 'ra_jalan' THEN
                INSERT INTO lelang_bid (tenant_id, lelang_id, vendor_id, lelang_bid_harga, lelang_bid_rank, lelang_bid_waktu, lelang_bid_memicu_perpanjangan, created_by, updated_by)
                SELECT v_instansi, v_lel, x.vid, round(v_hps * x.faktor, 2), 1, now() - (x.menit * interval '1 minute'), false, v_actor, v_actor
                  FROM (VALUES (v_alfa, 0.965, 110), (v_gamma, 0.960, 90), (v_alfa, 0.955, 70), (v_gamma, 0.950, 45), (v_alfa, 0.945, 20)) AS x(vid, faktor, menit);
            END IF;
        END IF;

        -- ── Klarifikasi/negosiasi (bila tahapnya sudah selesai; pengadaan langsung hanya pemenang) ──
        v_idx := array_position(v_kodes, 'klarifikasi_negosiasi');
        IF v_idx IS NOT NULL AND v_idx < v_cur THEN
            FOR r IN SELECT * FROM (VALUES (v_alfa, 0.95), (v_gamma, 0.92)) AS x(vid, faktor) LOOP
                CONTINUE WHEN NOT (r.vid = ANY (v_vendors));
                v_harga := round(v_hps * r.faktor, 2);
                v_neg := gen_random_uuid();
                INSERT INTO negosiasi (negosiasi_id, tenant_id, paket_id, vendor_id, negosiasi_ronde, negosiasi_penawaran, negosiasi_tawar_balik, negosiasi_harga_akhir, negosiasi_status,
                    negosiasi_status_approval, negosiasi_tanggal_ba, pajak_tipe, created_by, updated_by)
                VALUES (v_neg, v_instansi, v_paket, r.vid, 1, v_harga, round(v_harga * 0.98, 2), round(v_harga * 0.985, 2), 'lanjut', 'approved', v_t0 + interval '24 days', 1, v_actor, v_actor);
                INSERT INTO negosiasi_rincian (tenant_id, negosiasi_id, rincian_nama, rincian_qty, rincian_satuan, rincian_harga_satuan, rincian_subtotal, rincian_urutan, created_by)
                VALUES (v_instansi, v_neg, 'Paket pekerjaan ' || v_first, 1, 'paket', round(v_harga * 0.985, 2), round(v_harga * 0.985, 2), 1, v_actor);
            END LOOP;
        END IF;

        -- ── Penetapan pemenang (bila tahapnya sudah selesai) ──
        v_idx := array_position(v_kodes, 'penetapan_pemenang');
        IF v_idx IS NOT NULL AND v_idx < v_cur THEN
            INSERT INTO penetapan (penetapan_id, tenant_id, paket_id, vendor_id_pemenang, penetapan_dasar_ranking, penetapan_status, penetapan_tanggal, penetapan_oleh, penetapan_catatan,
                spp_nomor, spp_tanggal, penetap_nama, penetap_jabatan, created_by, updated_by)
            VALUES (gen_random_uuid(), v_instansi, v_paket, v_winner, '[]'::jsonb, 'ditetapkan', v_t0 + interval '28 days', v_kasub, 'Data uji',
                    'SPP/2026/10T' || lpad(sc.no::text, 2, '0'), v_t0 + interval '28 days', 'Kepala Pengadaan', 'Kasub Pengadaan', v_actor, v_actor);
        END IF;

        -- ── Kontrak: T6 pola B selesai penuh; T7 pola A jalur Legal ──
        IF sc.varian IN ('selesai', 'legal') THEN
            v_nilai := round(v_hps * 0.95 * 0.985, 2);
            v_kon := gen_random_uuid();
            INSERT INTO kontrak (kontrak_id, tenant_id, paket_id, vendor_id, kontrak_pola_penutupan, kontrak_nomor, kontrak_nilai, kontrak_mulai, kontrak_selesai, kontrak_status, created_by, updated_by)
            VALUES (v_kon, v_instansi, v_paket, v_winner, CASE WHEN sc.varian = 'selesai' THEN 'po_spk_agreement_bast' ELSE 'legal_handoff' END,
                    'KTR/2026/10T' || lpad(sc.no::text, 2, '0'), v_nilai, current_date - 30, current_date + 60,
                    CASE WHEN sc.varian = 'selesai' THEN 'selesai' ELSE 'berjalan' END, v_actor, v_actor);
            INSERT INTO kontrak_versi (tenant_id, kontrak_id, kontrak_versi_nomor, kontrak_versi_tipe, kontrak_versi_url, kontrak_versi_nama, kontrak_versi_ket, created_by)
            VALUES (v_instansi, v_kon, 1, 'draft', '/storage/seed/lorem-ipsum.pdf', 'Draf Kontrak', 'Draf awal untuk ditinjau penyedia', v_actor);
            INSERT INTO po_spk (tenant_id, kontrak_id, po_spk_nominal, po_spk_ruang_lingkup, po_spk_termin, po_spk_status, created_by, updated_by)
            VALUES (v_instansi, v_kon, v_nilai, 'Pengadaan ' || v_first || ' sesuai KAK',
                    jsonb_build_array(jsonb_build_object('nama', 'Uang muka', 'persen', 30, 'nominal', round(v_nilai * 0.3, 2), 'keterangan', 'Setelah SPK terbit'),
                                      jsonb_build_object('nama', 'Pelunasan', 'persen', 70, 'nominal', round(v_nilai * 0.7, 2), 'keterangan', 'Setelah serah terima')),
                    CASE WHEN sc.varian = 'selesai' THEN 'selesai' ELSE 'issued' END, v_actor, v_actor);
            IF sc.varian = 'selesai' THEN
                INSERT INTO kontrak_versi (tenant_id, kontrak_id, kontrak_versi_nomor, kontrak_versi_tipe, kontrak_versi_url, kontrak_versi_nama, kontrak_versi_ket, created_by)
                VALUES (v_instansi, v_kon, 2, 'revisi', '/storage/seed/lorem-ipsum.pdf', 'Kontrak Final', 'Setelah revisi dan tanda tangan', v_actor);
                INSERT INTO agreement (tenant_id, kontrak_id, agreement_url, agreement_tanggal_tanda_tangan, created_by, updated_by)
                VALUES (v_instansi, v_kon, '/storage/seed/lorem-ipsum.pdf', current_date - 28, v_actor, v_actor);
                INSERT INTO kick_off (tenant_id, kontrak_id, kick_off_jadwal, kick_off_notulen_url, created_by, updated_by)
                VALUES (v_instansi, v_kon, now() - interval '25 days', '/storage/seed/lorem-ipsum.pdf', v_actor, v_actor);
                INSERT INTO bast (tenant_id, kontrak_id, bast_dokumen_url, bast_dikirim_pada, bast_status, bast_pemeriksa_user_id, created_by, updated_by, approved_by)
                VALUES (v_instansi, v_kon, '/storage/seed/lorem-ipsum.pdf', now() - interval '3 days', 'approved', v_pbast, v_actor, v_pbast, v_pbast);
            ELSE
                INSERT INTO kontrak_legal (tenant_id, kontrak_id, kontrak_legal_tanggal, kontrak_legal_status, kontrak_legal_alasan_kembali, created_by, updated_by)
                VALUES (v_instansi, v_kon, current_date - 2, 'dikembalikan', 'Pasal sanksi keterlambatan belum sesuai kebijakan; mohon disesuaikan lalu kirim ulang.', v_legal, v_legal);
            END IF;
        END IF;

        RAISE NOTICE '180: skenario T% (% / %) → paket % dibuat.', sc.no, sc.metode, sc.varian, v_kode;
    END LOOP;

    -- ───────── 2. Melengkapi S1–S6: rincian harga penawaran ─────────
    INSERT INTO penawaran_rincian (tenant_id, bidding_submission_id, paket_item_id, rincian_nama, rincian_spesifikasi, rincian_wilayah, rincian_qty, rincian_satuan,
        rincian_harga_satuan, rincian_subtotal, rincian_urutan, created_by)
    SELECT s.tenant_id, s.bidding_submission_id, pi.paket_item_id, pi.nama, pi.spesifikasi, 'Nasional', pi.qty, pi.satuan,
           round(s.bidding_submission_harga / NULLIF(pi.qty, 0), 2), s.bidding_submission_harga, pi.urutan, v_actor
      FROM bidding_submission s
      JOIN bidding_ronde br ON br.bidding_ronde_id = s.bidding_ronde_id
      JOIN paket_tahap pt ON pt.paket_tahap_id = br.paket_tahap_id
      JOIN paket p ON p.paket_id = pt.paket_id AND p.paket_judul LIKE 'Paket Uji S%'
      JOIN paket_item pi ON pi.paket_id = p.paket_id
     WHERE s.bidding_submission_harga IS NOT NULL AND pi.qty > 0
       AND (SELECT count(*) FROM paket_item x WHERE x.paket_id = p.paket_id) = 1
       AND NOT EXISTS (SELECT 1 FROM penawaran_rincian x WHERE x.bidding_submission_id = s.bidding_submission_id);

    RAISE NOTICE '180: seed dummy tahap lengkap selesai (schema %).', v_schema;
END $$;
