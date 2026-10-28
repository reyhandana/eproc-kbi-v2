-- =============================================================================
-- 220 — Seed contoh perjalanan: PR → ProcReq (konsolidasi) → Paket published
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Isi (tanda [S220] / nomor *-S220-*):
--   A. 3 Purchase Request disetujui (Unit IT / Keuangan / Akademik — laptop)
--   B. 1 ProcReq konsolidasi dari 3 PR → status menjadi_paket
--      (+ 1 ProcReq pending terpisah untuk uji tab Persetujuan)
--   C. 1 Paket Pengadaan status published dari ProcReq konsolidasi
--   D. audit_log + status_history agar tab Riwayat menampilkan perjalanan
--
-- Idempoten: hapus dulu entitas bertanda S220, lalu insert ulang.
-- Prasyarat: organisasi, md_metode, md_jenis_pengadaan, vendor aktif, fw_users.
--
-- Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/220_seed_pr_sampai_paket_published.sql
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
    v_approver text;
    v_jenis uuid;
    v_metode uuid;
    v_eval uuid;
    v_org_it uuid;
    v_org_keu uuid;
    v_org_aka uuid;
    v_tahun int := EXTRACT(YEAR FROM CURRENT_DATE)::int;
    v_tahun_txt text := to_char(CURRENT_DATE, 'YYYY');
    v_vend uuid[];
    n_del int;

    -- ID tetap untuk jejak mudah dilacak
    v_pr1 uuid := 'a2200001-0001-4000-8000-000000000001';
    v_pr2 uuid := 'a2200001-0001-4000-8000-000000000002';
    v_pr3 uuid := 'a2200001-0001-4000-8000-000000000003';
    v_pr4 uuid := 'a2200001-0001-4000-8000-000000000004'; -- PR sumber ProcReq pending
    v_lg1 uuid := 'a2200002-0001-4000-8000-000000000001';
    v_lg2 uuid := 'a2200002-0001-4000-8000-000000000002';
    v_lg3 uuid := 'a2200002-0001-4000-8000-000000000003';
    v_lg4 uuid := 'a2200002-0001-4000-8000-000000000004';
    v_li1 uuid := 'a2200003-0001-4000-8000-000000000001';
    v_li2 uuid := 'a2200003-0001-4000-8000-000000000002';
    v_li3 uuid := 'a2200003-0001-4000-8000-000000000003';
    v_li4 uuid := 'a2200003-0001-4000-8000-000000000004';
    v_preq uuid := 'a2200010-0001-4000-8000-000000000001'; -- konsolidasi → paket
    v_preq_pending uuid := 'a2200010-0001-4000-8000-000000000002';
    v_pi1 uuid := 'a2200011-0001-4000-8000-000000000001';
    v_pi2 uuid := 'a2200011-0001-4000-8000-000000000002';
    v_pi3 uuid := 'a2200011-0001-4000-8000-000000000003';
    v_pi4 uuid := 'a2200011-0001-4000-8000-000000000004';
    v_paket uuid := 'a2200020-0001-4000-8000-000000000001';

    v_hps numeric := 150000000;
    v_t0 date := DATE '2026-10-22';
    v_t1 date := DATE '2026-11-20';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    SELECT tenant_id INTO v_instansi FROM organisasi LIMIT 1;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Tidak ada organisasi/tenant. Jalankan seed struktur dulu.';
    END IF;

    SELECT user_id INTO v_actor FROM fw_users WHERE username = 'said' LIMIT 1;
    IF v_actor IS NULL THEN
        SELECT user_id INTO v_actor FROM fw_users
         ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1;
    END IF;
    v_actor := COALESCE(v_actor, 'seed-220');

    SELECT user_id INTO v_approver FROM fw_users WHERE username = 'admin' LIMIT 1;
    v_approver := COALESCE(v_approver, v_actor);

    SELECT jenis_pengadaan_id INTO v_jenis
      FROM md_jenis_pengadaan WHERE jenis_pengadaan_nama ILIKE 'Barang' LIMIT 1;
    IF v_jenis IS NULL THEN
        SELECT jenis_pengadaan_id INTO v_jenis FROM md_jenis_pengadaan ORDER BY 1 LIMIT 1;
    END IF;

    SELECT metode_id, evaluasi_metode_id INTO v_metode, v_eval
      FROM md_metode WHERE metode_kode = 'tender-terbatas' LIMIT 1;
    IF v_metode IS NULL THEN
        SELECT metode_id, evaluasi_metode_id INTO v_metode, v_eval FROM md_metode ORDER BY 1 LIMIT 1;
    END IF;

    SELECT organisasi_id INTO v_org_it FROM organisasi WHERE organisasi_kode = 'BAG-PER' LIMIT 1;
    SELECT organisasi_id INTO v_org_keu FROM organisasi WHERE organisasi_kode = 'BAG-ANG' LIMIT 1;
    SELECT organisasi_id INTO v_org_aka FROM organisasi WHERE organisasi_kode = 'BAG-ADM' LIMIT 1;
    v_org_it := COALESCE(v_org_it, (SELECT organisasi_id FROM organisasi LIMIT 1));
    v_org_keu := COALESCE(v_org_keu, v_org_it);
    v_org_aka := COALESCE(v_org_aka, v_org_it);

    SELECT array_agg(vendor_id) INTO v_vend FROM (
        SELECT vendor_id FROM vendor
         WHERE instansi_id = v_instansi AND vendor_status = 'active'
         ORDER BY vendor_id LIMIT 2
    ) s;

    -- ── Hapus seed S220 lama (urut anak → induk) ──
    IF to_regclass(format('%I.paket', v_schema)) IS NOT NULL THEN
        DELETE FROM paket_status_history WHERE paket_id IN (
            SELECT paket_id FROM paket WHERE instansi_id = v_instansi
              AND (paket_kode LIKE 'PKT-' || v_tahun_txt || '-S220-%' OR paket_judul LIKE '%[S220]%')
        );
        DELETE FROM paket_vendor WHERE paket_id IN (
            SELECT paket_id FROM paket WHERE instansi_id = v_instansi
              AND (paket_kode LIKE 'PKT-' || v_tahun_txt || '-S220-%' OR paket_judul LIKE '%[S220]%')
        );
        DELETE FROM paket_tim WHERE paket_id IN (
            SELECT paket_id FROM paket WHERE instansi_id = v_instansi
              AND (paket_kode LIKE 'PKT-' || v_tahun_txt || '-S220-%' OR paket_judul LIKE '%[S220]%')
        );
        DELETE FROM paket_persyaratan WHERE paket_id IN (
            SELECT paket_id FROM paket WHERE instansi_id = v_instansi
              AND (paket_kode LIKE 'PKT-' || v_tahun_txt || '-S220-%' OR paket_judul LIKE '%[S220]%')
        );
        DELETE FROM paket_tahap WHERE paket_id IN (
            SELECT paket_id FROM paket WHERE instansi_id = v_instansi
              AND (paket_kode LIKE 'PKT-' || v_tahun_txt || '-S220-%' OR paket_judul LIKE '%[S220]%')
        );
        DELETE FROM paket_item WHERE paket_id IN (
            SELECT paket_id FROM paket WHERE instansi_id = v_instansi
              AND (paket_kode LIKE 'PKT-' || v_tahun_txt || '-S220-%' OR paket_judul LIKE '%[S220]%')
        );
        DELETE FROM paket_proc_req WHERE paket_id IN (
            SELECT paket_id FROM paket WHERE instansi_id = v_instansi
              AND (paket_kode LIKE 'PKT-' || v_tahun_txt || '-S220-%' OR paket_judul LIKE '%[S220]%')
        );
        DELETE FROM paket_detail WHERE paket_id IN (
            SELECT paket_id FROM paket WHERE instansi_id = v_instansi
              AND (paket_kode LIKE 'PKT-' || v_tahun_txt || '-S220-%' OR paket_judul LIKE '%[S220]%')
        );
        DELETE FROM paket WHERE instansi_id = v_instansi
          AND (paket_kode LIKE 'PKT-' || v_tahun_txt || '-S220-%' OR paket_judul LIKE '%[S220]%');
    END IF;

    IF to_regclass(format('%I.proc_req', v_schema)) IS NOT NULL THEN
        DELETE FROM proc_req_status_history WHERE proc_req_id IN (
            SELECT proc_req_id FROM proc_req WHERE instansi_id = v_instansi
              AND (proc_req_nomor LIKE 'PRQ-' || v_tahun_txt || '-S220-%' OR proc_req_judul LIKE '%[S220]%')
        );
        DELETE FROM proc_req_vendor WHERE proc_req_id IN (
            SELECT proc_req_id FROM proc_req WHERE instansi_id = v_instansi
              AND (proc_req_nomor LIKE 'PRQ-' || v_tahun_txt || '-S220-%' OR proc_req_judul LIKE '%[S220]%')
        );
        DELETE FROM proc_req_tim WHERE proc_req_id IN (
            SELECT proc_req_id FROM proc_req WHERE instansi_id = v_instansi
              AND (proc_req_nomor LIKE 'PRQ-' || v_tahun_txt || '-S220-%' OR proc_req_judul LIKE '%[S220]%')
        );
        DELETE FROM proc_req_dokumen WHERE proc_req_id IN (
            SELECT proc_req_id FROM proc_req WHERE instansi_id = v_instansi
              AND (proc_req_nomor LIKE 'PRQ-' || v_tahun_txt || '-S220-%' OR proc_req_judul LIKE '%[S220]%')
        );
        DELETE FROM proc_req_persyaratan WHERE proc_req_id IN (
            SELECT proc_req_id FROM proc_req WHERE instansi_id = v_instansi
              AND (proc_req_nomor LIKE 'PRQ-' || v_tahun_txt || '-S220-%' OR proc_req_judul LIKE '%[S220]%')
        );
        DELETE FROM proc_req_tahap WHERE proc_req_id IN (
            SELECT proc_req_id FROM proc_req WHERE instansi_id = v_instansi
              AND (proc_req_nomor LIKE 'PRQ-' || v_tahun_txt || '-S220-%' OR proc_req_judul LIKE '%[S220]%')
        );
        DELETE FROM proc_req_item_source WHERE proc_req_item_id IN (
            SELECT i.proc_req_item_id FROM proc_req_item i
              JOIN proc_req p ON p.proc_req_id = i.proc_req_id
             WHERE p.tenant_id = v_instansi
               AND (p.proc_req_nomor LIKE 'PRQ-' || v_tahun_txt || '-S220-%' OR p.proc_req_judul LIKE '%[S220]%')
        );
        DELETE FROM proc_req_item WHERE proc_req_id IN (
            SELECT proc_req_id FROM proc_req WHERE instansi_id = v_instansi
              AND (proc_req_nomor LIKE 'PRQ-' || v_tahun_txt || '-S220-%' OR proc_req_judul LIKE '%[S220]%')
        );
        DELETE FROM proc_req WHERE instansi_id = v_instansi
          AND (proc_req_nomor LIKE 'PRQ-' || v_tahun_txt || '-S220-%' OR proc_req_judul LIKE '%[S220]%');
    END IF;

    IF to_regclass(format('%I.audit_log', v_schema)) IS NOT NULL THEN
        DELETE FROM audit_log
         WHERE instansi_id = v_instansi
           AND audit_log_id_entitas IN (v_pr1, v_pr2, v_pr3, v_pr4, v_preq, v_preq_pending, v_paket);
    END IF;

    CREATE TEMP TABLE _s220_old_pr ON COMMIT DROP AS
    SELECT request_id FROM request
     WHERE instansi_id = v_instansi
       AND (request_nomor LIKE 'PR-' || v_tahun_txt || '-S220-%' OR request_judul LIKE '%[S220]%');

    IF EXISTS (SELECT 1 FROM _s220_old_pr) THEN
        DELETE FROM request_vendor WHERE request_id IN (SELECT request_id FROM _s220_old_pr);
        DELETE FROM request_tim WHERE request_id IN (SELECT request_id FROM _s220_old_pr);
        DELETE FROM request_dokumen WHERE request_id IN (SELECT request_id FROM _s220_old_pr);
        DELETE FROM request_detail WHERE request_id IN (SELECT request_id FROM _s220_old_pr);
        DELETE FROM request_lingkup_item WHERE request_lingkup_id IN (
            SELECT request_lingkup_id FROM request_lingkup WHERE request_id IN (SELECT request_id FROM _s220_old_pr)
        );
        DELETE FROM request_lingkup WHERE request_id IN (SELECT request_id FROM _s220_old_pr);
        DELETE FROM request WHERE request_id IN (SELECT request_id FROM _s220_old_pr);
        GET DIAGNOSTICS n_del = ROW_COUNT;
        RAISE NOTICE '220: hapus PR S220 lama = %', n_del;
    END IF;

    -- ══════════════════════════════════════════════════════════
    -- A. 3 (+1) Purchase Request disetujui
    -- ══════════════════════════════════════════════════════════
    INSERT INTO request (
        request_id, tenant_id, unit_id, organisasi_id, metode_id, jenis_pengadaan_id,
        request_judul, request_deskripsi, request_hps, request_status, request_nomor,
        request_tanggal, request_pic, request_kategori, request_lokasi, request_sumber_anggaran,
        request_pagu, request_saldo_reserved, request_prioritas, request_tanggal_dibutuhkan,
        request_punya_calon_vendor, created_by, updated_by, approved_by, created_at, updated_at
    ) VALUES
    (v_pr1, v_instansi, 'BAG-PER', v_org_it, v_metode, v_jenis,
     'Pengadaan Laptop Unit IT',
     'Kebutuhan laptop operasional Unit IT untuk staf support.',
     75000000, 'disetujui', 'PR-' || v_tahun_txt || '-S220-01',
     DATE '2026-10-01', 'Pemohon IT', 'Barang', 'Kantor Pusat', 'RKAT 2026 - Operasional',
     80000000, false, 'Normal', DATE '2026-11-15',
     false, v_actor, v_actor, v_approver, TIMESTAMP '2026-10-01 09:00:00+07', TIMESTAMP '2026-10-05 14:00:00+07'),
    (v_pr2, v_instansi, 'BAG-ANG', v_org_keu, v_metode, v_jenis,
     'Pengadaan Laptop Unit Keuangan',
     'Laptop untuk analisis anggaran dan pelaporan keuangan.',
     80000000, 'disetujui', 'PR-' || v_tahun_txt || '-S220-02',
     DATE '2026-10-03', 'Pemohon Keuangan', 'Barang', 'Kantor Pusat', 'RKAT 2026 - Operasional',
     85000000, false, 'Normal', DATE '2026-11-18',
     false, v_actor, v_actor, v_approver, TIMESTAMP '2026-10-03 10:00:00+07', TIMESTAMP '2026-10-07 11:00:00+07'),
    (v_pr3, v_instansi, 'BAG-ADM', v_org_aka, v_metode, v_jenis,
     'Pengadaan Laptop & Docking Akademik',
     'Laptop dan docking untuk staf akademik / administrasi.',
     22000000, 'disetujui', 'PR-' || v_tahun_txt || '-S220-03',
     DATE '2026-10-05', 'Pemohon Akademik', 'Barang', 'Kantor Pusat', 'RKAT 2026 - Operasional',
     25000000, false, 'Mendesak', DATE '2026-11-20',
     false, v_actor, v_actor, v_approver, TIMESTAMP '2026-10-05 08:30:00+07', TIMESTAMP '2026-10-08 16:00:00+07'),
    (v_pr4, v_instansi, 'BAG-PER', v_org_it, v_metode, v_jenis,
     'Monitor Tambahan Unit IT (pending paket)',
     'Monitor cadangan — dialokasikan ke ProcReq pending uji persetujuan.',
     15000000, 'disetujui', 'PR-' || v_tahun_txt || '-S220-04',
     DATE '2026-10-10', 'Pemohon IT', 'Barang', 'Kantor Pusat', 'RKAT 2026 - Operasional',
     18000000, false, 'Normal', DATE '2026-12-01',
     false, v_actor, v_actor, v_approver, TIMESTAMP '2026-10-10 09:00:00+07', TIMESTAMP '2026-10-12 10:00:00+07');

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'request_reviewed_at'
    ) THEN
        UPDATE request SET request_reviewed_at = updated_at, request_reviewed_by = v_approver
         WHERE request_id IN (v_pr1, v_pr2, v_pr3, v_pr4);
    END IF;

    INSERT INTO request_detail (
        request_id, tenant_id, request_target_pelaksanaan, request_jangka_waktu,
        request_jenis_kontrak, request_cara_pembayaran, created_by, updated_by
    )
    SELECT x, v_instansi, 'Triwulan IV ' || v_tahun_txt, '45 hari kalender',
           'harga-satuan', 'Pembayaran setelah BAST.', v_actor, v_actor
      FROM unnest(ARRAY[v_pr1, v_pr2, v_pr3, v_pr4]) x;

    INSERT INTO request_lingkup (
        request_lingkup_id, tenant_id, request_id, request_lingkup_nama,
        request_lingkup_uraian, request_lingkup_urutan, created_by, updated_by
    ) VALUES
    (v_lg1, v_instansi, v_pr1, 'Perangkat IT', 'Laptop operasional Unit IT', 1, v_actor, v_actor),
    (v_lg2, v_instansi, v_pr2, 'Perangkat IT', 'Laptop operasional Unit Keuangan', 1, v_actor, v_actor),
    (v_lg3, v_instansi, v_pr3, 'Perangkat IT', 'Laptop & docking akademik', 1, v_actor, v_actor),
    (v_lg4, v_instansi, v_pr4, 'Perangkat IT', 'Monitor tambahan', 1, v_actor, v_actor);

    INSERT INTO request_lingkup_item (
        request_lingkup_item_id, tenant_id, request_lingkup_id,
        request_lingkup_item_nama, request_lingkup_item_spesifikasi,
        request_lingkup_item_qty, request_lingkup_item_satuan,
        request_lingkup_item_harga_satuan, request_lingkup_item_subtotal,
        request_lingkup_item_urutan, created_by, updated_by
    ) VALUES
    (v_li1, v_instansi, v_lg1, 'Laptop Lenovo ThinkPad L14',
     'Intel i5, RAM 16GB, SSD 512GB', 5, 'unit', 15000000, 75000000, 1, v_actor, v_actor),
    (v_li2, v_instansi, v_lg2, 'Laptop Operasional HP ProBook',
     'Intel i5, RAM 16GB, SSD 512GB', 10, 'unit', 8000000, 80000000, 1, v_actor, v_actor),
    (v_li3, v_instansi, v_lg3, 'Perlengkapan & Docking Laptop',
     'Docking USB-C + hub', 10, 'unit', 1100000, 11000000, 1, v_actor, v_actor),
    (v_li4, v_instansi, v_lg4, 'Monitor 24 inci IPS',
     'FHD, HDMI, VESA', 5, 'unit', 3000000, 15000000, 1, v_actor, v_actor);

    -- Audit PR (untuk tab Riwayat)
    INSERT INTO audit_log (
        tenant_id, audit_log_tipe_entitas, audit_log_id_entitas,
        audit_log_aksi, audit_log_aktor_user_id, audit_log_waktu
    ) VALUES
    (v_instansi, 'request', v_pr1, 'insert', v_actor, TIMESTAMP '2026-10-01 09:05:00+07'),
    (v_instansi, 'request', v_pr1, 'submit', v_actor, TIMESTAMP '2026-10-02 10:00:00+07'),
    (v_instansi, 'request', v_pr1, 'approve', v_approver, TIMESTAMP '2026-10-05 14:00:00+07'),
    (v_instansi, 'request', v_pr2, 'insert', v_actor, TIMESTAMP '2026-10-03 10:05:00+07'),
    (v_instansi, 'request', v_pr2, 'submit', v_actor, TIMESTAMP '2026-10-04 09:00:00+07'),
    (v_instansi, 'request', v_pr2, 'approve', v_approver, TIMESTAMP '2026-10-07 11:00:00+07'),
    (v_instansi, 'request', v_pr3, 'insert', v_actor, TIMESTAMP '2026-10-05 08:35:00+07'),
    (v_instansi, 'request', v_pr3, 'submit', v_actor, TIMESTAMP '2026-10-06 13:00:00+07'),
    (v_instansi, 'request', v_pr3, 'approve', v_approver, TIMESTAMP '2026-10-08 16:00:00+07'),
    (v_instansi, 'request', v_pr4, 'insert', v_actor, TIMESTAMP '2026-10-10 09:05:00+07'),
    (v_instansi, 'request', v_pr4, 'submit', v_actor, TIMESTAMP '2026-10-11 10:00:00+07'),
    (v_instansi, 'request', v_pr4, 'approve', v_approver, TIMESTAMP '2026-10-12 10:00:00+07');

    -- ══════════════════════════════════════════════════════════
    -- B1. ProcReq konsolidasi → menjadi_paket
    -- ══════════════════════════════════════════════════════════
    INSERT INTO proc_req (
        proc_req_id, tenant_id, proc_req_nomor, proc_req_judul, proc_req_deskripsi,
        proc_req_pola, proc_req_status, proc_req_prioritas,
        organisasi_id, unit_id, tahun_anggaran, kategori, metode_id, jenis_pengadaan_id,
        jenis_kontrak, lokasi, sumber_anggaran, kode_anggaran, pagu, hps,
        tkdn, kbli, tgl_mulai, tgl_selesai,
        created_by, updated_by, approved_by, created_at, updated_at
    ) VALUES (
        v_preq, v_instansi,
        'PRQ-' || v_tahun_txt || '-S220-01',
        'Pengadaan Laptop Operasional Lintas Unit',
        'Konsolidasi kebutuhan laptop dari Unit IT, Keuangan, dan Akademik.',
        'konsolidasi', 'menjadi_paket', 'Sedang',
        v_org_it, 'BAG-PER', v_tahun, 'Barang', v_metode, v_jenis,
        'lumsum', 'Kantor Pusat', 'RKAT 2026 - Operasional', 'RKAT-2026-S220',
        v_hps, v_hps, 40, ARRAY['62011'], v_t0, v_t1,
        v_actor, v_actor, v_approver,
        TIMESTAMP '2026-10-15 09:00:00+07', TIMESTAMP '2026-10-20 15:00:00+07'
    );

    INSERT INTO proc_req_item (
        proc_req_item_id, tenant_id, proc_req_id, nama, spesifikasi,
        qty, satuan, harga_satuan, subtotal, urutan, created_by, updated_by
    ) VALUES
    (v_pi1, v_instansi, v_preq, 'Laptop Lenovo ThinkPad L14',
     'Intel i5, RAM 16GB, SSD 512GB', 5, 'unit', 15000000, 75000000, 1, v_actor, v_actor),
    (v_pi2, v_instansi, v_preq, 'Laptop Operasional HP ProBook',
     'Intel i5, RAM 16GB, SSD 512GB', 8, 'unit', 8000000, 64000000, 2, v_actor, v_actor),
    (v_pi3, v_instansi, v_preq, 'Perlengkapan & Docking Laptop',
     'Docking USB-C + hub', 10, 'unit', 1100000, 11000000, 3, v_actor, v_actor);

    INSERT INTO proc_req_item_source (
        tenant_id, proc_req_item_id, request_lingkup_item_id, qty_alokasi, nilai_alokasi, created_by
    ) VALUES
    (v_instansi, v_pi1, v_li1, 5, 75000000, v_actor),
    (v_instansi, v_pi2, v_li2, 8, 64000000, v_actor),
    (v_instansi, v_pi3, v_li3, 10, 11000000, v_actor);

    INSERT INTO proc_req_tahap (tenant_id, proc_req_id, tahap_id, urutan, mulai, selesai, wajib, created_by)
    SELECT v_instansi, v_preq, mt.tahap_id, mt.metode_tahap_urutan,
           (v_t0 + ((mt.metode_tahap_urutan - 1) * 5))::timestamp,
           (v_t0 + (mt.metode_tahap_urutan * 5) - 1)::timestamp,
           mt.metode_tahap_wajib, v_actor
      FROM md_metode_tahap mt
     WHERE mt.tenant_id = v_instansi AND mt.metode_id = v_metode AND mt.metode_tahap_default;

    INSERT INTO proc_req_persyaratan (tenant_id, proc_req_id, nama, wajib, dipilih, urutan, created_by) VALUES
    (v_instansi, v_preq, 'NIB / Izin Usaha', true, true, 1, v_actor),
    (v_instansi, v_preq, 'NPWP', true, true, 2, v_actor),
    (v_instansi, v_preq, 'Surat Penawaran', true, true, 3, v_actor);

    INSERT INTO proc_req_dokumen (
        tenant_id, proc_req_id, jenis, nama, nomor, tanggal, url, created_by
    ) VALUES
    (v_instansi, v_preq, 'HPS', 'Estimasi Harga Paket Laptop', 'HPS-S220-01', DATE '2026-10-16',
     '/storage/seed/lorem-ipsum.pdf', v_actor),
    (v_instansi, v_preq, 'Spesifikasi', 'Spesifikasi Teknis Laptop', 'SPEK-S220-01', DATE '2026-10-16',
     '/storage/seed/lorem-ipsum.pdf', v_actor);

    INSERT INTO proc_req_tim (tenant_id, proc_req_id, user_id, peran, created_by)
    VALUES (v_instansi, v_preq, v_actor, 'pengadaan', v_actor);

    INSERT INTO proc_req_vendor (tenant_id, proc_req_id, vendor_id, created_by)
    SELECT v_instansi, v_preq, x, v_actor FROM unnest(COALESCE(v_vend, ARRAY[]::uuid[])) x;

    INSERT INTO proc_req_status_history (tenant_id, proc_req_id, status_dari, status_ke, user_id, catatan, created_at) VALUES
    (v_instansi, v_preq, NULL, 'draft', v_actor, 'Draft paket konsolidasi laptop', TIMESTAMP '2026-10-15 09:00:00+07'),
    (v_instansi, v_preq, 'draft', 'pending', v_actor, 'Diajukan untuk persetujuan', TIMESTAMP '2026-10-16 10:00:00+07'),
    (v_instansi, v_preq, 'pending', 'disetujui', v_approver, 'Disetujui pejabat', TIMESTAMP '2026-10-18 14:30:00+07'),
    (v_instansi, v_preq, 'disetujui', 'menjadi_paket', v_actor, 'Dibentuk menjadi paket published', TIMESTAMP '2026-10-20 15:00:00+07');

    INSERT INTO audit_log (
        tenant_id, audit_log_tipe_entitas, audit_log_id_entitas,
        audit_log_aksi, audit_log_aktor_user_id, audit_log_waktu
    ) VALUES
    (v_instansi, 'proc_req', v_preq, 'insert', v_actor, TIMESTAMP '2026-10-15 09:05:00+07'),
    (v_instansi, 'proc_req', v_preq, 'update', v_actor, TIMESTAMP '2026-10-15 11:00:00+07'),
    (v_instansi, 'proc_req', v_preq, 'submit', v_actor, TIMESTAMP '2026-10-16 10:00:00+07');

    -- ══════════════════════════════════════════════════════════
    -- B2. ProcReq pending (uji tab Persetujuan)
    -- ══════════════════════════════════════════════════════════
    INSERT INTO proc_req (
        proc_req_id, tenant_id, proc_req_nomor, proc_req_judul, proc_req_deskripsi,
        proc_req_pola, proc_req_status, proc_req_prioritas,
        organisasi_id, unit_id, tahun_anggaran, kategori, metode_id, jenis_pengadaan_id,
        jenis_kontrak, lokasi, sumber_anggaran, kode_anggaran, pagu, hps,
        tgl_mulai, tgl_selesai, created_by, updated_by, created_at, updated_at
    ) VALUES (
        v_preq_pending, v_instansi,
        'PRQ-' || v_tahun_txt || '-S220-02',
        'Pengadaan Monitor Unit IT (Menunggu Persetujuan)',
        'ProcReq pending untuk uji form/alur persetujuan di detail paket.',
        'pr_langsung', 'pending', 'Sedang',
        v_org_it, 'BAG-PER', v_tahun, 'Barang', v_metode, v_jenis,
        'lumsum', 'Kantor Pusat', 'RKAT 2026 - Operasional', 'RKAT-2026-S220B',
        15000000, 15000000, v_t0, v_t1,
        v_actor, v_actor, TIMESTAMP '2026-10-18 09:00:00+07', TIMESTAMP '2026-10-19 10:00:00+07'
    );

    INSERT INTO proc_req_item (
        proc_req_item_id, tenant_id, proc_req_id, nama, spesifikasi,
        qty, satuan, harga_satuan, subtotal, urutan, created_by, updated_by
    ) VALUES
    (v_pi4, v_instansi, v_preq_pending, 'Monitor 24 inci IPS',
     'FHD, HDMI, VESA', 5, 'unit', 3000000, 15000000, 1, v_actor, v_actor);

    INSERT INTO proc_req_item_source (
        tenant_id, proc_req_item_id, request_lingkup_item_id, qty_alokasi, nilai_alokasi, created_by
    ) VALUES (v_instansi, v_pi4, v_li4, 5, 15000000, v_actor);

    INSERT INTO proc_req_tim (tenant_id, proc_req_id, user_id, peran, created_by)
    VALUES (v_instansi, v_preq_pending, v_actor, 'pengadaan', v_actor);

    INSERT INTO proc_req_status_history (tenant_id, proc_req_id, status_dari, status_ke, user_id, catatan, created_at) VALUES
    (v_instansi, v_preq_pending, NULL, 'draft', v_actor, 'Draft monitor', TIMESTAMP '2026-10-18 09:00:00+07'),
    (v_instansi, v_preq_pending, 'draft', 'pending', v_actor, 'Diajukan', TIMESTAMP '2026-10-19 10:00:00+07');

    INSERT INTO audit_log (
        tenant_id, audit_log_tipe_entitas, audit_log_id_entitas,
        audit_log_aksi, audit_log_aktor_user_id, audit_log_waktu
    ) VALUES
    (v_instansi, 'proc_req', v_preq_pending, 'insert', v_actor, TIMESTAMP '2026-10-18 09:05:00+07'),
    (v_instansi, 'proc_req', v_preq_pending, 'submit', v_actor, TIMESTAMP '2026-10-19 10:00:00+07');

    -- ══════════════════════════════════════════════════════════
    -- C. Paket published dari ProcReq konsolidasi
    -- ══════════════════════════════════════════════════════════
    INSERT INTO paket (
        paket_id, tenant_id, paket_kode, metode_id, evaluasi_metode_id, paket_pic_user_id,
        paket_judul, paket_deskripsi, paket_hps, paket_pagu, paket_tkdn, paket_status,
        organisasi_id, unit_id, tahun_anggaran, jenis_pengadaan_id, kategori, jenis_kontrak,
        lokasi, sumber_anggaran, kode_anggaran, created_by, updated_by, created_at, updated_at
    ) VALUES (
        v_paket, v_instansi,
        'PKT-' || v_tahun_txt || '-S220-01',
        v_metode, v_eval, v_actor,
        'Paket Laptop Operasional Lintas Unit',
        'Paket published dari konsolidasi 3 PR laptop (seed S220).',
        v_hps, v_hps, 40, 'published',
        v_org_it, 'BAG-PER', v_tahun, v_jenis, 'Barang', 'lumsum',
        'Kantor Pusat', 'RKAT 2026 - Operasional', 'RKAT-2026-S220',
        v_actor, v_actor, TIMESTAMP '2026-10-20 15:00:00+07', TIMESTAMP '2026-10-21 09:00:00+07'
    );

    INSERT INTO paket_detail (
        paket_id, tenant_id, paket_tanggal_mulai, paket_tanggal_selesai,
        paket_tanggal_publish, paket_kbli, created_by, updated_by
    ) VALUES (
        v_paket, v_instansi, v_t0, v_t1,
        TIMESTAMP '2026-10-21 09:00:00+07', ARRAY['62011'], v_actor, v_actor
    );

    INSERT INTO paket_proc_req (tenant_id, paket_id, proc_req_id, aktif, created_by)
    VALUES (v_instansi, v_paket, v_preq, true, v_actor);

    INSERT INTO paket_item (
        tenant_id, paket_id, proc_req_item_id, nama, spesifikasi,
        qty, satuan, harga_satuan, subtotal, urutan, created_by
    )
    SELECT v_instansi, v_paket, proc_req_item_id, nama, spesifikasi,
           qty, satuan, harga_satuan, subtotal, urutan, v_actor
      FROM proc_req_item WHERE proc_req_id = v_preq;

    INSERT INTO paket_tahap (
        paket_tahap_id, tenant_id, paket_id, tahap_id, paket_tahap_urutan,
        paket_tahap_status, paket_tahap_mulai, paket_tahap_selesai,
        paket_tahap_wajib, created_by, updated_by
    )
    SELECT gen_random_uuid(), v_instansi, v_paket, tahap_id, urutan,
           'pending', mulai, selesai, wajib, v_actor, v_actor
      FROM proc_req_tahap WHERE proc_req_id = v_preq;

    INSERT INTO paket_persyaratan (tenant_id, paket_id, nama, wajib, dipilih, urutan, created_by)
    SELECT v_instansi, v_paket, nama, wajib, dipilih, urutan, v_actor
      FROM proc_req_persyaratan WHERE proc_req_id = v_preq;

    INSERT INTO paket_tim (tenant_id, paket_id, user_id, peran, created_by)
    SELECT v_instansi, v_paket, user_id, peran, v_actor
      FROM proc_req_tim WHERE proc_req_id = v_preq;

    INSERT INTO paket_vendor (tenant_id, paket_id, vendor_id, created_by)
    SELECT v_instansi, v_paket, vendor_id, v_actor
      FROM proc_req_vendor WHERE proc_req_id = v_preq;

    INSERT INTO paket_status_history (tenant_id, paket_id, status_dari, status_ke, user_id, catatan, created_at) VALUES
    (v_instansi, v_paket, NULL, 'draft', v_actor, 'Dibentuk dari ProcReq S220-01', TIMESTAMP '2026-10-20 15:00:00+07'),
    (v_instansi, v_paket, 'draft', 'published', v_actor, 'Paket dipublikasikan (seed S220)', TIMESTAMP '2026-10-21 09:00:00+07');

    RAISE NOTICE '220: seed selesai — PR S220-01..04, ProcReq S220-01 (menjadi_paket) + S220-02 (pending), Paket PKT-%-S220-01 published (schema %).',
        v_tahun_txt, v_schema;
END $$;
