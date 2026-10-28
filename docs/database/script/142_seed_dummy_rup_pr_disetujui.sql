-- =============================================================================
-- 142 — Seed dummy: 10 paket RUP + 10 Purchase Request berstatus Disetujui
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090 (organisasi), 114/115 (plan, request), master metode & jenis pengadaan
--
-- Tujuan: bahan uji Procurement Request.
--  • 10 paket RUP (status disetujui, saldo = pagu, belum dipakai PR) → pola RUP langsung
--  • 10 Purchase Request (status disetujui, masing-masing 3 item, tidak terkait RUP)
--    → pola konsolidasi dan pemecahan
-- Semua baris diberi judul berawalan "Dummy RUP n –" / "Dummy PR n –" dan dilewati bila sudah ada.
-- Nomor melanjutkan angka tertinggi (RUP-{tahun}-NNNN, PR-{tahun}-NNNN).
--
-- Idempoten: dicek per judul. Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/142_seed_dummy_rup_pr_disetujui.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_instansi uuid;
    v_admin text;
    v_plan uuid;
    v_tahun int := 2026;
    v_jenis uuid;
    v_n_rup int;
    v_n_pr int;
    v_n_item int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    SELECT tenant_id INTO v_instansi FROM md_metode ORDER BY created_at LIMIT 1;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Master metode pengadaan belum ada.';
    END IF;
    SELECT user_id INTO v_admin FROM fw_users WHERE username = 'admin' LIMIT 1;
    SELECT jenis_pengadaan_id INTO v_jenis FROM md_jenis_pengadaan WHERE instansi_id = v_instansi ORDER BY created_at LIMIT 1;

    -- Header RUP aktif untuk tahun ini (dipakai ulang bila sudah ada).
    SELECT plan_id INTO v_plan FROM plan
     WHERE instansi_id = v_instansi AND plan_tipe = 'rup' AND plan_tahun = v_tahun AND plan_status = 'aktif'
     ORDER BY created_at LIMIT 1;
    IF v_plan IS NULL THEN
        v_plan := gen_random_uuid();
        INSERT INTO plan (plan_id, tenant_id, plan_tipe, plan_tahun, unit_id, plan_status, created_by, updated_by, approved_by)
        VALUES (v_plan, v_instansi, 'rup', v_tahun, 'DIR-PENG', 'aktif', v_admin, v_admin, v_admin);
    END IF;

    -- ── 10 paket RUP disetujui ──
    CREATE TEMP TABLE _seed_rup (
        n int, nama text, unit text, pagu numeric, volume numeric, satuan text,
        sumber text, tgl_mulai date, tgl_kontrak date
    ) ON COMMIT DROP;
    INSERT INTO _seed_rup VALUES
        (1, 'Dummy RUP 1 – Pengadaan Laptop Operasional Kantor', 'Direktorat Pengadaan', 450000000, 30, 'unit', 'RKAP 2026', DATE '2026-11-03', DATE '2026-12-10'),
        (2, 'Dummy RUP 2 – Pengadaan Alat Tulis Kantor Semester II', 'Bagian Administrasi Pengadaan', 85000000, 12, 'paket', 'RKAP 2026', DATE '2026-10-20', DATE '2026-11-25'),
        (3, 'Dummy RUP 3 – Jasa Pemeliharaan Gedung Kantor Pusat', 'Bagian Pelaksanaan Pengadaan', 720000000, 12, 'bulan', 'RKAP 2026', DATE '2026-11-10', DATE '2027-01-05'),
        (4, 'Dummy RUP 4 – Pengadaan Server dan Perangkat Jaringan', 'Direktorat Keuangan', 1250000000, 6, 'unit', 'RKAP 2026', DATE '2026-11-17', DATE '2027-01-20'),
        (5, 'Dummy RUP 5 – Jasa Konsultan Penyusunan Standar Prosedur', 'Bagian Perencanaan Pengadaan', 310000000, 1, 'paket', 'RKAP 2026', DATE '2026-11-05', DATE '2026-12-20'),
        (6, 'Dummy RUP 6 – Pengadaan Kendaraan Dinas Operasional', 'Direktorat Pengadaan', 980000000, 4, 'unit', 'RKAP 2026', DATE '2026-12-01', DATE '2027-02-10'),
        (7, 'Dummy RUP 7 – Pengadaan Furnitur Ruang Rapat', 'Bagian Anggaran', 160000000, 1, 'paket', 'RKAP 2026', DATE '2026-10-27', DATE '2026-12-01'),
        (8, 'Dummy RUP 8 – Jasa Kebersihan dan Keamanan Kantor', 'Bagian Pembayaran', 540000000, 12, 'bulan', 'RKAP 2026', DATE '2026-11-12', DATE '2027-01-10'),
        (9, 'Dummy RUP 9 – Pengadaan Lisensi Perangkat Lunak Perkantoran', 'Subbagian Perencanaan dan RUP', 275000000, 150, 'lisensi', 'RKAP 2026', DATE '2026-11-08', DATE '2026-12-15'),
        (10, 'Dummy RUP 10 – Jasa Audit Sistem Informasi', 'Direktorat Keuangan', 420000000, 1, 'paket', 'RKAP 2026', DATE '2026-11-24', DATE '2027-01-15');

    WITH base AS (
        SELECT COALESCE(MAX(NULLIF(substring(plan_item_kode FROM '(\d+)$'), '')::int), 0) AS maks
          FROM plan_item WHERE instansi_id = v_instansi AND plan_item_kode LIKE 'RUP-' || v_tahun || '-%'
    ),
    todo AS (
        SELECT s.*, row_number() OVER (ORDER BY s.n) AS rn
          FROM _seed_rup s
         WHERE NOT EXISTS (SELECT 1 FROM plan_item x WHERE x.instansi_id = v_instansi AND x.plan_item_nama = s.nama)
    ),
    metode AS (
        SELECT metode_id, row_number() OVER (ORDER BY metode_nama) - 1 AS idx, count(*) OVER () AS total
          FROM md_metode WHERE instansi_id = v_instansi
    )
    INSERT INTO plan_item (
        plan_item_id, plan_id, tenant_id, plan_item_nama, plan_item_pagu, plan_item_saldo, plan_item_status,
        plan_item_kode, plan_item_unit, jenis_pengadaan_id, metode_id, plan_item_volume, plan_item_satuan,
        plan_item_sumber_anggaran, plan_item_uraian, plan_item_tgl_mulai_pengadaan, plan_item_tgl_target_kontrak,
        plan_item_pic, created_by, updated_by, approved_by
    )
    SELECT gen_random_uuid(), v_plan, v_instansi, t.nama, t.pagu, t.pagu, 'disetujui',
           'RUP-' || v_tahun || '-' || lpad((b.maks + t.rn)::text, 4, '0'), t.unit, v_jenis,
           (SELECT m.metode_id FROM metode m WHERE m.idx = (t.n - 1) % m.total LIMIT 1),
           t.volume, t.satuan, t.sumber, 'Data dummy untuk uji Procurement Request.',
           t.tgl_mulai, t.tgl_kontrak, 'Dummy Perencana', v_admin, v_admin, v_admin
      FROM todo t CROSS JOIN base b;
    GET DIAGNOSTICS v_n_rup = ROW_COUNT;

    -- ── 10 Purchase Request disetujui (+ 3 item) ──
    CREATE TEMP TABLE _seed_pr (n int, judul text, unit_kode text) ON COMMIT DROP;
    INSERT INTO _seed_pr VALUES
        (1, 'Dummy PR 1 – Permintaan Laptop Tim Perencanaan', 'SUB-RUP'),
        (2, 'Dummy PR 2 – Permintaan ATK Bagian Administrasi', 'BAG-ADM'),
        (3, 'Dummy PR 3 – Permintaan Pemeliharaan AC Gedung', 'BAG-PEL'),
        (4, 'Dummy PR 4 – Permintaan Perangkat Jaringan Kantor', 'SUB-HPS'),
        (5, 'Dummy PR 5 – Permintaan Konsultan Penyusunan SOP', 'BAG-PER'),
        (6, 'Dummy PR 6 – Permintaan Kendaraan Operasional', 'BAG-PEL'),
        (7, 'Dummy PR 7 – Permintaan Furnitur Ruang Rapat', 'SUB-DOK'),
        (8, 'Dummy PR 8 – Permintaan Layanan Kebersihan', 'SUB-BYR'),
        (9, 'Dummy PR 9 – Permintaan Lisensi Perangkat Lunak', 'SUB-RUP'),
        (10, 'Dummy PR 10 – Permintaan Audit Sistem Informasi', 'BAG-ANG');
    CREATE TEMP TABLE _seed_pr_item (pr int, urut int, nama text, qty numeric, satuan text, harga numeric) ON COMMIT DROP;
    INSERT INTO _seed_pr_item VALUES
        (1, 1, 'Laptop 14 inci i7 16GB', 10, 'unit', 14500000),
        (1, 2, 'Tas laptop', 10, 'buah', 350000),
        (1, 3, 'Mouse nirkabel', 10, 'buah', 180000),
        (2, 1, 'Kertas A4 80gr', 200, 'rim', 58000),
        (2, 2, 'Tinta printer set', 24, 'set', 420000),
        (2, 3, 'Map folder arsip', 500, 'buah', 4500),
        (3, 1, 'Servis berkala AC split', 40, 'unit', 650000),
        (3, 2, 'Penggantian freon', 40, 'unit', 450000),
        (3, 3, 'Cuci unit AC', 40, 'unit', 250000),
        (4, 1, 'Switch 24 port managed', 6, 'unit', 9800000),
        (4, 2, 'Access point wifi', 12, 'unit', 3200000),
        (4, 3, 'Kabel UTP cat6 (roll)', 8, 'roll', 1450000),
        (5, 1, 'Jasa konsultan senior', 3, 'orang-bulan', 48000000),
        (5, 2, 'Jasa konsultan asisten', 3, 'orang-bulan', 22000000),
        (5, 3, 'Biaya lokakarya', 2, 'kali', 15000000),
        (6, 1, 'Minibus dinas 1500cc', 2, 'unit', 285000000),
        (6, 2, 'Sepeda motor operasional', 6, 'unit', 24000000),
        (6, 3, 'Asuransi kendaraan', 8, 'unit', 6500000),
        (7, 1, 'Meja rapat 10 kursi', 2, 'set', 28000000),
        (7, 2, 'Kursi ergonomis', 20, 'buah', 2400000),
        (7, 3, 'Lemari arsip besi', 6, 'buah', 3600000),
        (8, 1, 'Petugas kebersihan', 8, 'orang-bulan', 4200000),
        (8, 2, 'Bahan pembersih', 12, 'bulan', 1800000),
        (8, 3, 'Peralatan kebersihan', 1, 'paket', 12000000),
        (9, 1, 'Lisensi suite perkantoran', 120, 'lisensi', 1450000),
        (9, 2, 'Lisensi antivirus', 120, 'lisensi', 320000),
        (9, 3, 'Dukungan teknis tahunan', 1, 'paket', 18000000),
        (10, 1, 'Audit keamanan aplikasi', 1, 'paket', 185000000),
        (10, 2, 'Uji penetrasi', 1, 'paket', 95000000),
        (10, 3, 'Laporan dan rekomendasi', 1, 'paket', 40000000);

    CREATE TEMP TABLE _new_pr (n int, request_id uuid, nomor text) ON COMMIT DROP;
    WITH base AS (
        SELECT COALESCE(MAX(NULLIF(substring(request_nomor FROM '(\d+)$'), '')::int), 0) AS maks
          FROM request WHERE instansi_id = v_instansi AND request_nomor LIKE 'PR-' || v_tahun || '-%'
    ),
    todo AS (
        SELECT p.*, row_number() OVER (ORDER BY p.n) AS rn
          FROM _seed_pr p
         WHERE NOT EXISTS (SELECT 1 FROM request x WHERE x.instansi_id = v_instansi AND x.request_judul = p.judul)
    ),
    metode AS (
        SELECT metode_id, row_number() OVER (ORDER BY metode_nama) - 1 AS idx, count(*) OVER () AS total
          FROM md_metode WHERE instansi_id = v_instansi
    ),
    hps AS (
        SELECT pr AS n, SUM(qty * harga) AS total FROM _seed_pr_item GROUP BY pr
    ),
    ins AS (
        INSERT INTO request (
            request_id, tenant_id, unit_id, organisasi_id, metode_id, jenis_pengadaan_id, request_judul,
            request_deskripsi, request_hps, request_status, request_nomor, request_tanggal, request_pic,
            request_kategori, request_pagu, request_saldo_reserved, created_by, updated_by, approved_by
        )
        SELECT gen_random_uuid(), v_instansi, o.organisasi_kode, o.organisasi_id,
               (SELECT m.metode_id FROM metode m WHERE m.idx = (t.n - 1) % m.total LIMIT 1), v_jenis, t.judul,
               'Data dummy untuk uji Procurement Request.', h.total, 'disetujui',
               'PR-' || v_tahun || '-' || lpad((b.maks + t.rn)::text, 4, '0'),
               DATE '2026-09-15' + (t.n * 2), 'Dummy Pemohon', 'Barang', round(h.total * 1.1, 2), false,
               v_admin, v_admin, v_admin
          FROM todo t
          CROSS JOIN base b
          JOIN hps h ON h.n = t.n
          LEFT JOIN organisasi o ON o.tenant_id = v_instansi AND o.organisasi_kode = t.unit_kode
        RETURNING request_id, request_judul, request_nomor
    )
    INSERT INTO _new_pr SELECT p.n, i.request_id, i.request_nomor FROM ins i JOIN _seed_pr p ON p.judul = i.request_judul;
    GET DIAGNOSTICS v_n_pr = ROW_COUNT;

    INSERT INTO request_detail (
        request_id, tenant_id, request_target_pelaksanaan, request_jangka_waktu, request_jenis_kontrak,
        request_cara_pembayaran, created_by, updated_by
    )
    SELECT r.request_id, v_instansi, 'Triwulan IV 2026', '60 hari kalender', 'harga-satuan',
           'Pembayaran bertahap setelah serah terima barang.', v_admin, v_admin
      FROM _new_pr r;

    -- Satu lingkup per PR, tiga item per lingkup.
    CREATE TEMP TABLE _new_lingkup (pr int, lingkup_id uuid) ON COMMIT DROP;
    WITH l AS (
        INSERT INTO request_lingkup (request_lingkup_id, tenant_id, request_id, request_lingkup_nama, request_lingkup_uraian,
                                     request_lingkup_urutan, created_by, updated_by)
        SELECT gen_random_uuid(), v_instansi, r.request_id, 'Lingkup Utama', 'Rincian kebutuhan barang/jasa.', 1, v_admin, v_admin
          FROM _new_pr r
        RETURNING request_lingkup_id, request_id
    )
    INSERT INTO _new_lingkup SELECT r.n, l.request_lingkup_id FROM l JOIN _new_pr r ON r.request_id = l.request_id;

    INSERT INTO request_lingkup_item (
        request_lingkup_item_id, tenant_id, request_lingkup_id, request_lingkup_item_nama, request_lingkup_item_qty,
        request_lingkup_item_satuan, request_lingkup_item_harga_satuan, request_lingkup_item_subtotal,
        request_lingkup_item_urutan, created_by, updated_by
    )
    SELECT gen_random_uuid(), v_instansi, nl.lingkup_id, i.nama, i.qty, i.satuan, i.harga, round(i.qty * i.harga, 2), i.urut, v_admin, v_admin
      FROM _seed_pr_item i JOIN _new_lingkup nl ON nl.pr = i.pr;
    GET DIAGNOSTICS v_n_item = ROW_COUNT;

    RAISE NOTICE '142: RUP baru %, PR baru %, item PR baru % (schema %).', v_n_rup, v_n_pr, v_n_item, v_schema;
END $$;
