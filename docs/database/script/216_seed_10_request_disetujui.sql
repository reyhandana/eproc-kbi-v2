-- =============================================================================
-- 216 — Seed 10 Purchase Request berstatus disetujui (+ lingkup/item)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Tujuan: data siap dialokasikan ke Buat Paket (item sisa qty > 0).
--
-- Tidak wipe data lain. Idempoten: hapus dulu PR dengan nomor PR-{tahun}-S216-01..10
-- (atau judul bertanda [S216]), lalu insert ulang.
--
-- Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/216_seed_10_request_disetujui.sql
--   (bila owner tabel ≠ DB_USER: psql -U <owner> …)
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
    v_org uuid;
    v_org_per uuid;
    v_org_pel uuid;
    v_org_adm uuid;
    v_org_ang uuid;
    v_metode_tender uuid;
    v_metode_terbatas uuid;
    v_metode_pl uuid;
    v_tahun text := to_char(CURRENT_DATE, 'YYYY');
    n_del int;
    n_ins int;
    v_has_reviewed boolean;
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

    SELECT user_id INTO v_actor FROM fw_users WHERE username = 'said' LIMIT 1;
    IF v_actor IS NULL THEN
        SELECT user_id INTO v_actor
          FROM fw_users
         ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
         LIMIT 1;
    END IF;
    v_actor := COALESCE(v_actor, 'seed-216');

    SELECT jenis_pengadaan_id INTO v_jenis
      FROM md_jenis_pengadaan WHERE jenis_pengadaan_nama = 'Barang' LIMIT 1;
    IF v_jenis IS NULL THEN
        SELECT jenis_pengadaan_id INTO v_jenis FROM md_jenis_pengadaan ORDER BY 1 LIMIT 1;
    END IF;

    SELECT organisasi_id INTO v_org_per FROM organisasi WHERE organisasi_kode = 'BAG-PER' LIMIT 1;
    SELECT organisasi_id INTO v_org_pel FROM organisasi WHERE organisasi_kode = 'BAG-PEL' LIMIT 1;
    SELECT organisasi_id INTO v_org_adm FROM organisasi WHERE organisasi_kode = 'BAG-ADM' LIMIT 1;
    SELECT organisasi_id INTO v_org_ang FROM organisasi WHERE organisasi_kode = 'BAG-ANG' LIMIT 1;
    v_org := COALESCE(v_org_per, v_org_pel, v_org_adm, (SELECT organisasi_id FROM organisasi LIMIT 1));
    v_org_per := COALESCE(v_org_per, v_org);
    v_org_pel := COALESCE(v_org_pel, v_org);
    v_org_adm := COALESCE(v_org_adm, v_org);
    v_org_ang := COALESCE(v_org_ang, v_org);

    SELECT metode_id INTO v_metode_tender FROM md_metode WHERE metode_nama = 'Tender' LIMIT 1;
    SELECT metode_id INTO v_metode_terbatas FROM md_metode WHERE metode_nama = 'Tender Terbatas' LIMIT 1;
    SELECT metode_id INTO v_metode_pl FROM md_metode WHERE metode_nama = 'Penunjukan Langsung' LIMIT 1;

    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'request_reviewed_at'
    ) INTO v_has_reviewed;

    -- ── Hapus seed S216 sebelumnya (idempoten) ──
    CREATE TEMP TABLE _s216_old ON COMMIT DROP AS
    SELECT request_id
      FROM request
     WHERE instansi_id = v_instansi
       AND (
            request_nomor LIKE 'PR-' || v_tahun || '-S216-%'
         OR request_judul LIKE '%[S216]%'
       );

    IF EXISTS (SELECT 1 FROM _s216_old) THEN
        IF to_regclass(format('%I.proc_req_item_source', v_schema)) IS NOT NULL THEN
            DELETE FROM proc_req_item_source
             WHERE request_lingkup_item_id IN (
                SELECT li.request_lingkup_item_id
                  FROM request_lingkup_item li
                  JOIN request_lingkup l ON l.request_lingkup_id = li.request_lingkup_id
                 WHERE l.request_id IN (SELECT request_id FROM _s216_old)
             );
        END IF;
        IF to_regclass(format('%I.paket_request', v_schema)) IS NOT NULL THEN
            DELETE FROM paket_request WHERE request_id IN (SELECT request_id FROM _s216_old);
        END IF;
        DELETE FROM request_vendor WHERE request_id IN (SELECT request_id FROM _s216_old);
        DELETE FROM request_tim WHERE request_id IN (SELECT request_id FROM _s216_old);
        DELETE FROM request_dokumen WHERE request_id IN (SELECT request_id FROM _s216_old);
        DELETE FROM request_detail WHERE request_id IN (SELECT request_id FROM _s216_old);
        DELETE FROM request_lingkup_item
         WHERE request_lingkup_id IN (
            SELECT request_lingkup_id FROM request_lingkup
             WHERE request_id IN (SELECT request_id FROM _s216_old)
         );
        DELETE FROM request_lingkup WHERE request_id IN (SELECT request_id FROM _s216_old);
        DELETE FROM request WHERE request_id IN (SELECT request_id FROM _s216_old);
        GET DIAGNOSTICS n_del = ROW_COUNT;
        RAISE NOTICE '216: hapus seed S216 lama = %', n_del;
    END IF;

    -- ── Data 10 PR disetujui ──
    CREATE TEMP TABLE _seed (
        n int PRIMARY KEY,
        judul text,
        deskripsi text,
        unit_kode text,
        org uuid,
        metode uuid,
        kategori text,
        prioritas text,
        sumber text,
        pagu numeric,
        lokasi text,
        tgl date,
        tgl_butuh date,
        lingkup text,
        item_nama text,
        item_spes text,
        qty numeric,
        satuan text,
        harga numeric
    ) ON COMMIT DROP;

    INSERT INTO _seed VALUES
    (1, 'Pengadaan Laptop Operasional Unit',
     'Kebutuhan laptop untuk staf operasional lintas unit.',
     'BAG-PER', v_org_per, v_metode_tender, 'Barang', 'Normal', 'RKAT 2026 - Operasional',
     148000000, 'Kantor Pusat', DATE '2026-10-01', DATE '2026-11-15',
     'Perangkat IT', 'Laptop', 'Laptop bisnis 14 inci, RAM 16GB', 10, 'unit', 14800000),
    (2, 'Monitor Dual Display Ruang Kerja',
     'Monitor tambahan untuk produktivitas ruang kerja.',
     'BAG-ADM', v_org_adm, v_metode_terbatas, 'Barang', 'Normal', 'RKAT 2026 - Operasional',
     45000000, 'Kantor Pusat', DATE '2026-10-02', DATE '2026-11-20',
     'Perangkat IT', 'Monitor 27 inci', 'IPS 1440p, USB-C', 15, 'unit', 3000000),
    (3, 'Printer Multifunction Departemen',
     'Printer jaringan A3/A4 untuk kebutuhan cetak dokumen.',
     'BAG-PEL', v_org_pel, v_metode_pl, 'Barang', 'Mendesak', 'OPEX Kantor',
     28000000, 'Kantor Pusat', DATE '2026-10-03', DATE '2026-11-10',
     'Peralatan Kantor', 'Printer MFP', 'Laser mono, duplex, network', 4, 'unit', 7000000),
    (4, 'Kursi Ergonomis Ruang Staf',
     'Penggantian kursi kerja ergonomis.',
     'BAG-ADM', v_org_adm, v_metode_tender, 'Barang', 'Normal', 'Anggaran Fasilitas',
     60000000, 'Kantor Pusat', DATE '2026-10-04', DATE '2026-12-01',
     'Furnitur', 'Kursi kerja', 'Adjustable, lumbar support', 40, 'unit', 1500000),
    (5, 'Meja Kerja Modular Open Space',
     'Meja modular untuk area open space.',
     'BAG-PER', v_org_per, v_metode_terbatas, 'Barang', 'Normal', 'Anggaran Fasilitas',
     72000000, 'Kantor Pusat', DATE '2026-10-05', DATE '2026-12-15',
     'Furnitur', 'Meja kerja 120cm', 'Kaki metal, top HPL', 24, 'unit', 3000000),
    (6, 'UPS Data Center Lantai 2',
     'UPS cadangan untuk rack server lantai 2.',
     'BAG-PEL', v_org_pel, v_metode_tender, 'Barang', 'Sangat Mendesak', 'CAPEX TI',
     95000000, 'Data Center', DATE '2026-10-06', DATE '2026-11-05',
     'Infrastruktur TI', 'UPS 10 kVA', 'Online double conversion', 2, 'unit', 47500000),
    (7, 'Switch Network Access Floor',
     'Switch akses untuk perluasan jaringan lantai kerja.',
     'BAG-ANG', v_org_ang, v_metode_terbatas, 'Barang', 'Mendesak', 'CAPEX TI',
     84000000, 'Kantor Pusat', DATE '2026-10-07', DATE '2026-11-25',
     'Jaringan', 'Switch 48-port PoE', 'Layer 2 managed', 6, 'unit', 14000000),
    (8, 'Proyektor Ruang Rapat Utama',
     'Proyektor ruang rapat direksi dan utama.',
     'BAG-ADM', v_org_adm, v_metode_pl, 'Barang', 'Normal', 'Anggaran Umum',
     36000000, 'Ruang Rapat', DATE '2026-10-08', DATE '2026-11-30',
     'AV', 'Proyektor laser', '5000 lumen, HDMI', 3, 'unit', 12000000),
    (9, 'AC Split Ruang Server Backup',
     'Pendingin ruang server backup cabang.',
     'BAG-PEL', v_org_pel, v_metode_tender, 'Barang', 'Mendesak', 'OPEX Fasilitas',
     52000000, 'Cabang Surabaya', DATE '2026-10-09', DATE '2026-12-10',
     'Tata Udara', 'AC split 2 PK', 'Inverter, R32', 4, 'unit', 13000000),
    (10, 'ATK dan Kertas Cetak Semester',
     'Persediaan ATK dan kertas untuk semester berjalan.',
     'BAG-ANG', v_org_ang, v_metode_pl, 'Barang', 'Normal', 'RKAT 2026 - Operasional',
     25000000, 'Gudang Pusat', DATE '2026-10-10', DATE '2026-11-01',
     'ATK', 'Paket ATK semester', 'Kertas A4, tinta, alat tulis', 1, 'paket', 25000000);

    CREATE TEMP TABLE _new_pr (n int PRIMARY KEY, request_id uuid NOT NULL) ON COMMIT DROP;

    WITH ins AS (
        INSERT INTO request (
            request_id, tenant_id, unit_id, organisasi_id, metode_id, jenis_pengadaan_id,
            request_judul, request_deskripsi, request_hps, request_status, request_nomor,
            request_tanggal, request_pic, request_kategori, request_lokasi, request_sumber_anggaran,
            request_pagu, request_saldo_reserved, request_prioritas, request_tanggal_dibutuhkan,
            request_punya_calon_vendor, created_by, updated_by, approved_by,
            created_at, updated_at
        )
        SELECT gen_random_uuid(), v_instansi, s.unit_kode, s.org, s.metode, v_jenis,
               s.judul, s.deskripsi, round(s.qty * s.harga, 2), 'disetujui',
               'PR-' || v_tahun || '-S216-' || lpad(s.n::text, 2, '0'),
               s.tgl, 'Pemohon Seed S216', s.kategori, s.lokasi, s.sumber,
               s.pagu, false, s.prioritas, s.tgl_butuh,
               false, v_actor, v_actor, v_actor,
               now(), now()
          FROM _seed s
        RETURNING request_id, request_judul
    )
    INSERT INTO _new_pr (n, request_id)
    SELECT s.n, i.request_id
      FROM ins i
      JOIN _seed s ON s.judul = i.request_judul;
    GET DIAGNOSTICS n_ins = ROW_COUNT;

    IF v_has_reviewed THEN
        UPDATE request r
           SET request_reviewed_at = now(),
               request_reviewed_by = v_actor
          FROM _new_pr p
         WHERE r.request_id = p.request_id;
    END IF;

    INSERT INTO request_detail (
        request_id, tenant_id, request_target_pelaksanaan, request_jangka_waktu,
        request_jenis_kontrak, request_cara_pembayaran, created_by, updated_by
    )
    SELECT p.request_id, v_instansi,
           'Triwulan IV ' || v_tahun,
           '60 hari kalender',
           'harga-satuan',
           'Pembayaran setelah serah terima sesuai berita acara.',
           v_actor, v_actor
      FROM _new_pr p;

    CREATE TEMP TABLE _new_lingkup (n int PRIMARY KEY, lingkup_id uuid NOT NULL) ON COMMIT DROP;
    WITH l AS (
        INSERT INTO request_lingkup (
            request_lingkup_id, tenant_id, request_id, request_lingkup_nama,
            request_lingkup_uraian, request_lingkup_urutan, created_by, updated_by
        )
        SELECT gen_random_uuid(), v_instansi, p.request_id, s.lingkup,
               s.deskripsi, 1, v_actor, v_actor
          FROM _new_pr p
          JOIN _seed s ON s.n = p.n
        RETURNING request_lingkup_id, request_id
    )
    INSERT INTO _new_lingkup
    SELECT p.n, l.request_lingkup_id
      FROM l
      JOIN _new_pr p ON p.request_id = l.request_id;

    INSERT INTO request_lingkup_item (
        request_lingkup_item_id, tenant_id, request_lingkup_id,
        request_lingkup_item_nama, request_lingkup_item_spesifikasi,
        request_lingkup_item_qty, request_lingkup_item_satuan,
        request_lingkup_item_harga_satuan, request_lingkup_item_subtotal,
        request_lingkup_item_urutan, created_by, updated_by
    )
    SELECT gen_random_uuid(), v_instansi, nl.lingkup_id,
           s.item_nama, s.item_spes,
           s.qty, s.satuan, s.harga, round(s.qty * s.harga, 2),
           1, v_actor, v_actor
      FROM _seed s
      JOIN _new_lingkup nl ON nl.n = s.n;

    RAISE NOTICE '216: insert % PR disetujui (schema %, tahun %, nomor PR-%-S216-01..10).',
        n_ins, v_schema, v_tahun, v_tahun;
END $$;
