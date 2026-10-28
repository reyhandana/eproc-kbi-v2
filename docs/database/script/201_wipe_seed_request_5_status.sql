-- =============================================================================
-- 201 — Bersihkan semua Purchase Request lalu seed 5 contoh (variasi status)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Hapus: request (+ anak), tautan paket_request, sumber item ProcReq ke PR,
--        approval_instance tipe `request` (+ tugas / tautan publik).
-- Tidak menghapus header ProcReq/paket — hanya putus tautan ke PR.
--
-- Seed 5 PR (tahun 2026):
--   1 draft          — tanpa metode, tanpa calon vendor, prioritas Normal
--   2 pending        — usulan Tender, punya calon (terdaftar + baru), Mendesak
--   3 disetujui      — Tender Terbatas, tanpa calon, Sangat Mendesak
--   4 ditolak        — Penunjukan Langsung, punya calon terdaftar
--   5 dikembalikan   — tanpa metode, punya calon baru saja
--
-- Idempoten: selalu wipe penuh lalu insert ulang nomor PR-2026-0001..0005.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/201_wipe_seed_request_5_status.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_instansi uuid;
    v_actor text;
    v_jenis uuid;
    v_org_per uuid;
    v_org_pel uuid;
    v_org_adm uuid;
    v_metode_tender uuid;
    v_metode_terbatas uuid;
    v_metode_pl uuid;
    v_vendor1 uuid;
    v_vendor2 uuid;
    v_tahun text := to_char(CURRENT_DATE, 'YYYY');
    n_del int;
    n_ins int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    IF to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.request tidak ditemukan.', v_schema;
    END IF;

    SELECT tenant_id INTO v_instansi FROM organisasi LIMIT 1;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Tidak ada organisasi (tenant) untuk seed.';
    END IF;

    SELECT user_id INTO v_actor
      FROM fw_users
     ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
     LIMIT 1;
    v_actor := COALESCE(v_actor, 'seed-201');

    -- Prefer jenis bernama "Barang" (bukan seed lama "Barang MVP"); fallback baris pertama.
    SELECT jenis_pengadaan_id INTO v_jenis
      FROM md_jenis_pengadaan
     WHERE jenis_pengadaan_nama = 'Barang'
     LIMIT 1;
    IF v_jenis IS NULL THEN
        SELECT jenis_pengadaan_id INTO v_jenis FROM md_jenis_pengadaan ORDER BY jenis_pengadaan_nama LIMIT 1;
    END IF;

    SELECT organisasi_id INTO v_org_per FROM organisasi WHERE organisasi_kode = 'BAG-PER' LIMIT 1;
    SELECT organisasi_id INTO v_org_pel FROM organisasi WHERE organisasi_kode = 'BAG-PEL' LIMIT 1;
    SELECT organisasi_id INTO v_org_adm FROM organisasi WHERE organisasi_kode = 'BAG-ADM' LIMIT 1;
    v_org_per := COALESCE(v_org_per, v_org_pel, v_org_adm, (SELECT organisasi_id FROM organisasi LIMIT 1));
    v_org_pel := COALESCE(v_org_pel, v_org_per);
    v_org_adm := COALESCE(v_org_adm, v_org_per);

    SELECT metode_id INTO v_metode_tender FROM md_metode WHERE metode_nama = 'Tender' LIMIT 1;
    SELECT metode_id INTO v_metode_terbatas FROM md_metode WHERE metode_nama = 'Tender Terbatas' LIMIT 1;
    SELECT metode_id INTO v_metode_pl FROM md_metode WHERE metode_nama = 'Penunjukan Langsung' LIMIT 1;

    SELECT vendor_id INTO v_vendor1 FROM vendor WHERE vendor_status = 'active' ORDER BY vendor_nama LIMIT 1;
    SELECT vendor_id INTO v_vendor2 FROM vendor WHERE vendor_status = 'active' AND vendor_id IS DISTINCT FROM v_vendor1 ORDER BY vendor_nama LIMIT 1;

    -- ── 1) Approval PR ──
    IF to_regclass(format('%I.approval_tautan_publik', v_schema)) IS NOT NULL
       AND to_regclass(format('%I.approval_tugas', v_schema)) IS NOT NULL THEN
        DELETE FROM approval_tautan_publik tp
         WHERE tp.approval_tugas_id IN (
            SELECT t.approval_tugas_id
              FROM approval_tugas t
              JOIN approval_instance i ON i.approval_instance_id = t.approval_instance_id
             WHERE i.approval_instance_tipe_dokumen = 'request'
         );
    END IF;

    IF to_regclass(format('%I.approval_tugas', v_schema)) IS NOT NULL THEN
        DELETE FROM approval_tugas t
         USING approval_instance i
         WHERE t.approval_instance_id = i.approval_instance_id
           AND i.approval_instance_tipe_dokumen = 'request';
        GET DIAGNOSTICS n_del = ROW_COUNT;
        RAISE NOTICE '201: hapus approval_tugas request = %', n_del;
    END IF;

    IF to_regclass(format('%I.approval_instance', v_schema)) IS NOT NULL THEN
        DELETE FROM approval_instance WHERE approval_instance_tipe_dokumen = 'request';
        GET DIAGNOSTICS n_del = ROW_COUNT;
        RAISE NOTICE '201: hapus approval_instance request = %', n_del;
    END IF;

    -- ── 2) Tautan ke paket / ProcReq ──
    IF to_regclass(format('%I.paket_request', v_schema)) IS NOT NULL THEN
        DELETE FROM paket_request;
        GET DIAGNOSTICS n_del = ROW_COUNT;
        RAISE NOTICE '201: hapus paket_request = %', n_del;
    END IF;

    IF to_regclass(format('%I.proc_req_item_source', v_schema)) IS NOT NULL THEN
        DELETE FROM proc_req_item_source
         WHERE request_lingkup_item_id IN (SELECT request_lingkup_item_id FROM request_lingkup_item);
        GET DIAGNOSTICS n_del = ROW_COUNT;
        RAISE NOTICE '201: hapus proc_req_item_source = %', n_del;
    END IF;

    -- ── 3) Anak request ──
    DELETE FROM request_vendor;
    DELETE FROM request_tim;
    DELETE FROM request_dokumen;
    DELETE FROM request_detail;
    DELETE FROM request_lingkup_item;
    DELETE FROM request_lingkup;
    DELETE FROM request;
    GET DIAGNOSTICS n_del = ROW_COUNT;
    RAISE NOTICE '201: hapus request = %', n_del;

    -- ── 4) Seed 5 header ──
    CREATE TEMP TABLE _seed_pr (
        n int PRIMARY KEY,
        status text,
        judul text,
        deskripsi text,
        unit_kode text,
        org uuid,
        metode uuid,
        kategori text,
        prioritas text,
        sumber text,
        punya_calon boolean,
        pagu numeric,
        hps numeric,
        tgl date,
        tgl_butuh date,
        pic text
    ) ON COMMIT DROP;

    INSERT INTO _seed_pr VALUES
        (1, 'draft', 'Pengadaan Laptop Staf Perencanaan',
         'Draft — pengadaan perangkat kerja staf perencanaan.',
         'BAG-PER', v_org_per, NULL, 'Barang', 'Normal', 'Anggaran Operasional 2026',
         NULL, 75000000, 0, DATE '2026-10-01', DATE '2026-11-15', 'Pemohon Draft'),
        (2, 'pending', 'Jasa Konsultan Implementasi e-Procurement',
         'Menunggu persetujuan — konsultansi implementasi modul pengadaan.',
         'BAG-PEL', v_org_pel, v_metode_tender, 'Jasa Konsultansi', 'Mendesak', 'CAPEX Transformasi Digital',
         true, 450000000, 420000000, DATE '2026-10-05', DATE '2026-12-01', 'Pemohon Pending'),
        (3, 'disetujui', 'Pemeliharaan Aplikasi Inti Tahunan',
         'Sudah disetujui — kontrak pemeliharaan aplikasi inti.',
         'BAG-ADM', v_org_adm, v_metode_terbatas, 'Jasa Lainnya', 'Sangat Mendesak', 'OPEX TI',
         false, 180000000, 175000000, DATE '2026-09-20', DATE '2026-10-30', 'Pemohon Disetujui'),
        (4, 'ditolak', 'Pengadaan Furnitur Ruang Rapat',
         'Ditolak — spesifikasi belum sesuai standar organisasi.',
         'BAG-PER', v_org_per, v_metode_pl, 'Barang', 'Normal', 'Anggaran Umum',
         true, 95000000, 90000000, DATE '2026-09-10', DATE '2026-10-20', 'Pemohon Ditolak'),
        (5, 'dikembalikan', 'Jasa Kebersihan Gedung Kantor',
         'Dikembalikan untuk revisi — lengkapi rincian lingkup dan HPS.',
         'BAG-ADM', v_org_adm, NULL, 'Jasa Lainnya', 'Mendesak', 'Anggaran Fasilitas',
         true, 60000000, 55000000, DATE '2026-10-12', DATE '2026-11-30', 'Pemohon Revisi');

    CREATE TEMP TABLE _new_pr (n int PRIMARY KEY, request_id uuid NOT NULL) ON COMMIT DROP;

    WITH ins AS (
        INSERT INTO request (
            request_id, tenant_id, unit_id, organisasi_id, metode_id, jenis_pengadaan_id,
            request_judul, request_deskripsi, request_hps, request_status, request_nomor,
            request_tanggal, request_pic, request_kategori, request_sumber_anggaran,
            request_pagu, request_saldo_reserved, request_prioritas, request_tanggal_dibutuhkan,
            request_punya_calon_vendor, created_by, updated_by,
            approved_by
        )
        SELECT gen_random_uuid(), v_instansi, s.unit_kode, s.org, s.metode, v_jenis,
               s.judul, s.deskripsi, s.hps, s.status,
               'PR-' || v_tahun || '-' || lpad(s.n::text, 4, '0'),
               s.tgl, s.pic, s.kategori, s.sumber,
               s.pagu, false, s.prioritas, s.tgl_butuh,
               s.punya_calon, v_actor, v_actor,
               CASE WHEN s.status = 'disetujui' THEN v_actor ELSE NULL END
          FROM _seed_pr s
        RETURNING request_id, request_judul
    )
    INSERT INTO _new_pr (n, request_id)
    SELECT s.n, i.request_id
      FROM ins i
      JOIN _seed_pr s ON s.judul = i.request_judul;
    GET DIAGNOSTICS n_ins = ROW_COUNT;

    INSERT INTO request_detail (
        request_id, tenant_id, request_target_pelaksanaan, request_jangka_waktu,
        request_jenis_kontrak, request_cara_pembayaran, created_by, updated_by
    )
    SELECT r.request_id, v_instansi,
           CASE r.n
               WHEN 1 THEN 'Triwulan IV 2026'
               WHEN 2 THEN 'Semester II 2026'
               WHEN 3 THEN 'Tahun anggaran 2026–2027'
               WHEN 4 THEN 'Triwulan IV 2026'
               ELSE 'Q4 2026'
           END,
           CASE WHEN r.n IN (2, 3) THEN '90 hari kalender' ELSE '60 hari kalender' END,
           CASE WHEN r.n = 3 THEN 'lumpsum' ELSE 'harga-satuan' END,
           'Pembayaran setelah serah terima sesuai berita acara.',
           v_actor, v_actor
      FROM _new_pr r;

    -- Lingkup + item (semua kecuali draft yang sengaja minim — 1 item kecil)
    CREATE TEMP TABLE _new_lingkup (n int, lingkup_id uuid) ON COMMIT DROP;
    WITH l AS (
        INSERT INTO request_lingkup (
            request_lingkup_id, tenant_id, request_id, request_lingkup_nama,
            request_lingkup_uraian, request_lingkup_urutan, created_by, updated_by
        )
        SELECT gen_random_uuid(), v_instansi, r.request_id,
               CASE r.n
                   WHEN 1 THEN 'Perangkat keras'
                   WHEN 2 THEN 'Lingkup konsultansi'
                   WHEN 3 THEN 'Pemeliharaan sistem'
                   WHEN 4 THEN 'Furnitur ruang rapat'
                   ELSE 'Kebersihan gedung'
               END,
               'Rincian kebutuhan untuk uji tampilan daftar/detail/form.',
               1, v_actor, v_actor
          FROM _new_pr r
        RETURNING request_lingkup_id, request_id
    )
    INSERT INTO _new_lingkup
    SELECT r.n, l.request_lingkup_id FROM l JOIN _new_pr r ON r.request_id = l.request_id;

    CREATE TEMP TABLE _seed_item (
        n int, urut int, nama text, qty numeric, satuan text, harga numeric
    ) ON COMMIT DROP;
    INSERT INTO _seed_item VALUES
        (1, 1, 'Laptop bisnis 14 inci', 5, 'unit', 14000000),
        (2, 1, 'Analisis proses bisnis pengadaan', 1, 'paket', 150000000),
        (2, 2, 'Implementasi dan pelatihan', 1, 'paket', 270000000),
        (3, 1, 'Pemeliharaan aplikasi inti (12 bulan)', 1, 'paket', 175000000),
        (4, 1, 'Meja rapat modular', 4, 'unit', 12500000),
        (4, 2, 'Kursi rapat ergonomis', 20, 'unit', 2000000),
        (5, 1, 'Jasa kebersihan harian', 12, 'bulan', 4500000);

    INSERT INTO request_lingkup_item (
        request_lingkup_item_id, tenant_id, request_lingkup_id,
        request_lingkup_item_nama, request_lingkup_item_qty, request_lingkup_item_satuan,
        request_lingkup_item_harga_satuan, request_lingkup_item_subtotal,
        request_lingkup_item_urutan, created_by, updated_by
    )
    SELECT gen_random_uuid(), v_instansi, nl.lingkup_id,
           i.nama, i.qty, i.satuan, i.harga, round(i.qty * i.harga, 2),
           i.urut, v_actor, v_actor
      FROM _seed_item i
      JOIN _new_lingkup nl ON nl.n = i.n;

    -- Selaraskan HPS dari jumlah item
    UPDATE request r
       SET request_hps = x.total
      FROM (
        SELECT nl.n, SUM(round(i.qty * i.harga, 2)) AS total
          FROM _seed_item i
          JOIN _new_lingkup nl ON nl.n = i.n
         GROUP BY nl.n
      ) x
      JOIN _new_pr p ON p.n = x.n
     WHERE r.request_id = p.request_id;

    -- Calon vendor (PR 2, 4, 5)
    IF v_vendor1 IS NOT NULL THEN
        INSERT INTO request_vendor (
            request_vendor_id, tenant_id, request_id, vendor_id,
            request_vendor_nama, request_vendor_status, request_vendor_estimasi_harga,
            request_vendor_urutan, created_by, updated_by
        )
        SELECT gen_random_uuid(), v_instansi, p.request_id, v_vendor1,
               (SELECT vendor_nama FROM vendor WHERE vendor_id = v_vendor1),
               'terdaftar', 410000000, 1, v_actor, v_actor
          FROM _new_pr p WHERE p.n = 2;
    END IF;

    INSERT INTO request_vendor (
        request_vendor_id, tenant_id, request_id, vendor_id,
        request_vendor_nama, request_vendor_status, request_vendor_estimasi_harga,
        request_vendor_alasan, request_vendor_urutan, created_by, updated_by
    )
    SELECT gen_random_uuid(), v_instansi, p.request_id, NULL,
           'CV Mitra Baru Digital', 'baru', 395000000,
           'Punya pengalaman serupa di BUMN lain.', 2, v_actor, v_actor
      FROM _new_pr p WHERE p.n = 2;

    IF v_vendor2 IS NOT NULL THEN
        INSERT INTO request_vendor (
            request_vendor_id, tenant_id, request_id, vendor_id,
            request_vendor_nama, request_vendor_status, request_vendor_estimasi_harga,
            request_vendor_urutan, created_by, updated_by
        )
        SELECT gen_random_uuid(), v_instansi, p.request_id, v_vendor2,
               (SELECT vendor_nama FROM vendor WHERE vendor_id = v_vendor2),
               'terdaftar', 88000000, 1, v_actor, v_actor
          FROM _new_pr p WHERE p.n = 4;
    ELSIF v_vendor1 IS NOT NULL THEN
        INSERT INTO request_vendor (
            request_vendor_id, tenant_id, request_id, vendor_id,
            request_vendor_nama, request_vendor_status, request_vendor_estimasi_harga,
            request_vendor_urutan, created_by, updated_by
        )
        SELECT gen_random_uuid(), v_instansi, p.request_id, v_vendor1,
               (SELECT vendor_nama FROM vendor WHERE vendor_id = v_vendor1),
               'terdaftar', 88000000, 1, v_actor, v_actor
          FROM _new_pr p WHERE p.n = 4;
    END IF;

    INSERT INTO request_vendor (
        request_vendor_id, tenant_id, request_id, vendor_id,
        request_vendor_nama, request_vendor_status, request_vendor_estimasi_harga,
        request_vendor_alasan, request_vendor_urutan, created_by, updated_by
    )
    SELECT gen_random_uuid(), v_instansi, p.request_id, NULL,
           'UD Bersih Sentosa', 'baru', 52000000,
           'Vendor lokal dekat lokasi kerja.', 1, v_actor, v_actor
      FROM _new_pr p WHERE p.n = 5;

    RAISE NOTICE '201: seed request baru = % (schema %, tahun %).', n_ins, v_schema, v_tahun;
END $$;
