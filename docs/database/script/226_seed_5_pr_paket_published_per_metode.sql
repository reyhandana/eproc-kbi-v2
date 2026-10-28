-- =============================================================================
-- 226 — Seed 5 paket published dari PR disetujui, mewakili tiap metode
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Isi (tanda [S226] / nomor *-S226-*):
--   • 6 Purchase Request disetujui (paket #1 memakai 2 PR → bukti paket = 1+ PR)
--   • 5 Paket status published: 2 tender, 2 tender-terbatas, 1 penunjukan-langsung
--   • Item paket + alokasi PR (paket_item_source), tahap, persyaratan, dokumen,
--     tim, vendor (tender-terbatas / penunjukan-langsung), riwayat status + audit
--
-- Idempoten: hapus dulu entitas bertanda S226, lalu insert ulang.
-- Prasyarat: organisasi, md_metode (3 metode), md_jenis_pengadaan, vendor aktif, fw_users.
-- Tidak menyentuh seed S216 / S220.
--
-- Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/226_seed_5_pr_paket_published_per_metode.sql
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
    v_jenis_barang uuid;
    v_jenis_jasa uuid;
    v_tahun int := EXTRACT(YEAR FROM CURRENT_DATE)::int;
    v_tahun_txt text := to_char(CURRENT_DATE, 'YYYY');
    v_vend uuid[];
    v_n int;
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
    v_actor := COALESCE(v_actor, 'seed-226');
    SELECT user_id INTO v_approver FROM fw_users WHERE username = 'admin' LIMIT 1;
    v_approver := COALESCE(v_approver, v_actor);

    SELECT jenis_pengadaan_id INTO v_jenis_barang
      FROM md_jenis_pengadaan WHERE jenis_pengadaan_nama ILIKE 'Barang' LIMIT 1;
    IF v_jenis_barang IS NULL THEN
        SELECT jenis_pengadaan_id INTO v_jenis_barang FROM md_jenis_pengadaan ORDER BY 1 LIMIT 1;
    END IF;
    SELECT jenis_pengadaan_id INTO v_jenis_jasa
      FROM md_jenis_pengadaan WHERE jenis_pengadaan_nama ILIKE 'Jasa Lainnya' LIMIT 1;
    v_jenis_jasa := COALESCE(v_jenis_jasa, v_jenis_barang);

    SELECT array_agg(vendor_id) INTO v_vend FROM (
        SELECT vendor_id FROM vendor
         WHERE instansi_id = v_instansi AND vendor_status = 'active'
         ORDER BY vendor_id LIMIT 3
    ) s;
    v_vend := COALESCE(v_vend, ARRAY[]::uuid[]);

    -- ── Spesifikasi paket (idx 1–5) ──
    CREATE TEMP TABLE _s226_paket ON COMMIT DROP AS
    SELECT x.idx,
           format('a2260020-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS paket_id,
           'PKT-' || v_tahun_txt || '-S226-' || lpad(x.idx::text, 2, '0') AS paket_kode,
           x.metode_kode, x.judul, x.deskripsi, x.org_kode, x.jenis_kode, x.tkdn,
           x.publish_at::timestamptz AS publish_at, x.mulai::date AS mulai, x.selesai::date AS selesai,
           x.vendor_n
      FROM (VALUES
        (1, 'tender', 'Pengadaan Server dan Storage Data Center',
            'Paket tender umum dari 2 PR (server aplikasi + storage NAS).',
            'BAG-PER', 'barang', 40, '2026-10-12 09:00:00+07', '2026-10-13', '2026-12-12', 0),
        (2, 'tender', 'Pengadaan Proyektor dan Layar Ruang Kuliah',
            'Paket tender umum perlengkapan multimedia ruang kuliah.',
            'BAG-ADM', 'barang', 35, '2026-10-14 10:00:00+07', '2026-10-15', '2026-12-14', 0),
        (3, 'tender-terbatas', 'Pengadaan Switch Jaringan Access 48 Port',
            'Paket tender terbatas — penyedia diundang.',
            'BAG-PER', 'barang', 40, '2026-10-16 09:30:00+07', '2026-10-17', '2026-11-30', 3),
        (4, 'tender-terbatas', 'Jasa Pemeliharaan AC Gedung Kantor Pusat',
            'Paket tender terbatas jasa pemeliharaan rutin 12 bulan.',
            'BAG-ADM', 'jasa', 0, '2026-10-19 08:30:00+07', '2026-10-20', '2026-12-05', 2),
        (5, 'penunjukan-langsung', 'Jasa Konsultan Audit Keamanan Informasi',
            'Paket penunjukan langsung — satu penyedia ditunjuk.',
            'BAG-ANG', 'jasa', 0, '2026-10-21 14:00:00+07', '2026-10-22', '2026-11-20', 1)
      ) AS x(idx, metode_kode, judul, deskripsi, org_kode, jenis_kode, tkdn, publish_at, mulai, selesai, vendor_n);

    -- ── Spesifikasi PR (idx 1–6) → paket ──
    CREATE TEMP TABLE _s226_pr ON COMMIT DROP AS
    SELECT x.idx, x.paket_idx,
           format('a2260001-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS request_id,
           format('a2260002-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS lingkup_id,
           format('a2260003-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS item_id,
           'PR-' || v_tahun_txt || '-S226-' || lpad(x.idx::text, 2, '0') AS request_nomor,
           x.judul, x.uraian, x.org_kode, x.item_nama, x.spek, x.qty, x.satuan, x.harga,
           (x.qty * x.harga) AS subtotal,
           x.dibuat::timestamptz AS dibuat, x.disetujui::timestamptz AS disetujui
      FROM (VALUES
        (1, 1, 'Server Aplikasi Rack 2U',
            'Kebutuhan server aplikasi untuk layanan e-procurement.',
            'BAG-PER', 'Server Rack 2U', 'Xeon 16 core, RAM 128GB, SSD 2TB', 2, 'unit', 125000000,
            '2026-09-20 09:00:00+07', '2026-09-24 14:00:00+07'),
        (2, 1, 'Storage NAS 48TB',
            'Penyimpanan data dokumen pengadaan dan cadangan.',
            'BAG-PER', 'Storage NAS 48TB', 'RAID-6, 10GbE, garansi 3 tahun', 1, 'unit', 150000000,
            '2026-09-21 10:00:00+07', '2026-09-25 11:00:00+07'),
        (3, 2, 'Proyektor dan Layar Ruang Kuliah',
            'Penggantian proyektor lama di 10 ruang kuliah.',
            'BAG-ADM', 'Proyektor + Layar Elektrik', '5000 lumen, WUXGA, layar 120 inci', 20, 'unit', 12500000,
            '2026-09-22 08:30:00+07', '2026-09-27 15:00:00+07'),
        (4, 3, 'Switch Jaringan Access 48 Port',
            'Peremajaan switch access lantai 1–5 gedung utama.',
            'BAG-PER', 'Switch Access 48 Port PoE+', 'Layer 2/3 lite, 4x SFP+, rack mount', 10, 'unit', 18000000,
            '2026-09-23 09:00:00+07', '2026-09-29 10:00:00+07'),
        (5, 4, 'Jasa Pemeliharaan AC Gedung',
            'Pemeliharaan berkala AC split dan cassette 12 bulan.',
            'BAG-ADM', 'Jasa Pemeliharaan AC (per bulan)', '120 unit AC, 1 kunjungan/bulan', 12, 'bulan', 9000000,
            '2026-09-24 11:00:00+07', '2026-09-30 13:00:00+07'),
        (6, 5, 'Jasa Konsultan Audit Keamanan Informasi',
            'Audit keamanan aplikasi dan infrastruktur oleh konsultan independen.',
            'BAG-ANG', 'Jasa Audit Keamanan Informasi', 'Penetration test + laporan rekomendasi', 1, 'paket', 45000000,
            '2026-09-25 09:00:00+07', '2026-10-01 16:00:00+07')
      ) AS x(idx, paket_idx, judul, uraian, org_kode, item_nama, spek, qty, satuan, harga, dibuat, disetujui);

    -- ── Hapus seed S226 lama (anak → induk) ──
    CREATE TEMP TABLE _s226_old_paket ON COMMIT DROP AS
    SELECT paket_id FROM paket
     WHERE instansi_id = v_instansi
       AND (paket_kode LIKE 'PKT-' || v_tahun_txt || '-S226-%' OR paket_judul LIKE '%[S226]%');
    CREATE TEMP TABLE _s226_old_pr ON COMMIT DROP AS
    SELECT request_id FROM request
     WHERE instansi_id = v_instansi
       AND (request_nomor LIKE 'PR-' || v_tahun_txt || '-S226-%' OR request_judul LIKE '%[S226]%');

    DELETE FROM audit_log WHERE instansi_id = v_instansi AND audit_log_id_entitas IN (
        SELECT paket_id FROM _s226_old_paket UNION SELECT request_id FROM _s226_old_pr);
    DELETE FROM paket_status_history WHERE paket_id IN (SELECT paket_id FROM _s226_old_paket);
    DELETE FROM paket_vendor WHERE paket_id IN (SELECT paket_id FROM _s226_old_paket);
    DELETE FROM paket_tim WHERE paket_id IN (SELECT paket_id FROM _s226_old_paket);
    DELETE FROM paket_dokumen WHERE paket_id IN (SELECT paket_id FROM _s226_old_paket);
    DELETE FROM paket_persyaratan WHERE paket_id IN (SELECT paket_id FROM _s226_old_paket);
    DELETE FROM paket_tahap WHERE paket_id IN (SELECT paket_id FROM _s226_old_paket);
    DELETE FROM paket_item_source WHERE paket_item_id IN (
        SELECT paket_item_id FROM paket_item WHERE paket_id IN (SELECT paket_id FROM _s226_old_paket));
    DELETE FROM paket_item WHERE paket_id IN (SELECT paket_id FROM _s226_old_paket);
    DELETE FROM paket_detail WHERE paket_id IN (SELECT paket_id FROM _s226_old_paket);
    DELETE FROM paket WHERE paket_id IN (SELECT paket_id FROM _s226_old_paket);

    DELETE FROM request_vendor WHERE request_id IN (SELECT request_id FROM _s226_old_pr);
    DELETE FROM request_tim WHERE request_id IN (SELECT request_id FROM _s226_old_pr);
    DELETE FROM request_dokumen WHERE request_id IN (SELECT request_id FROM _s226_old_pr);
    DELETE FROM request_detail WHERE request_id IN (SELECT request_id FROM _s226_old_pr);
    DELETE FROM request_lingkup_item WHERE request_lingkup_id IN (
        SELECT request_lingkup_id FROM request_lingkup WHERE request_id IN (SELECT request_id FROM _s226_old_pr));
    DELETE FROM request_lingkup WHERE request_id IN (SELECT request_id FROM _s226_old_pr);
    DELETE FROM request WHERE request_id IN (SELECT request_id FROM _s226_old_pr);

    -- ══════════════════════════════════════════════════════════
    -- A. Purchase Request disetujui
    -- ══════════════════════════════════════════════════════════
    INSERT INTO request (
        request_id, tenant_id, unit_id, organisasi_id, metode_id, jenis_pengadaan_id,
        request_judul, request_deskripsi, request_hps, request_status, request_nomor,
        request_tanggal, request_pic, request_kategori, request_lokasi, request_sumber_anggaran,
        request_pagu, request_saldo_reserved, request_prioritas, request_tanggal_dibutuhkan,
        request_punya_calon_vendor, created_by, updated_by, approved_by, created_at, updated_at
    )
    SELECT r.request_id, v_instansi, r.org_kode, o.organisasi_id, m.metode_id,
           CASE WHEN p.jenis_kode = 'jasa' THEN v_jenis_jasa ELSE v_jenis_barang END,
           r.judul, r.uraian, r.subtotal, 'disetujui', r.request_nomor,
           r.dibuat::date, 'Pemohon ' || r.org_kode,
           CASE WHEN p.jenis_kode = 'jasa' THEN 'Jasa' ELSE 'Barang' END,
           'Kantor Pusat', 'RKAT ' || v_tahun_txt || ' - Operasional',
           round(r.subtotal * 1.05, 2), false, 'Normal', (r.disetujui::date + 45),
           (p.vendor_n > 0), v_actor, v_actor, v_approver, r.dibuat, r.disetujui
      FROM _s226_pr r
      JOIN _s226_paket p ON p.idx = r.paket_idx
      JOIN md_metode m ON m.metode_kode = p.metode_kode AND m.tenant_id = v_instansi
      LEFT JOIN organisasi o ON o.organisasi_kode = r.org_kode AND o.tenant_id = v_instansi;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'request_reviewed_at'
    ) THEN
        UPDATE request SET request_reviewed_at = updated_at, request_reviewed_by = v_approver
         WHERE request_id IN (SELECT request_id FROM _s226_pr);
    END IF;

    INSERT INTO request_detail (
        request_id, tenant_id, request_target_pelaksanaan, request_jangka_waktu,
        request_jenis_kontrak, request_cara_pembayaran, created_by, updated_by
    )
    SELECT request_id, v_instansi, 'Triwulan IV ' || v_tahun_txt, '60 hari kalender',
           'harga-satuan', 'Pembayaran setelah BAST.', v_actor, v_actor
      FROM _s226_pr;

    INSERT INTO request_lingkup (
        request_lingkup_id, tenant_id, request_id, request_lingkup_nama,
        request_lingkup_uraian, request_lingkup_urutan, created_by, updated_by
    )
    SELECT lingkup_id, v_instansi, request_id, item_nama, uraian, 1, v_actor, v_actor
      FROM _s226_pr;

    INSERT INTO request_lingkup_item (
        request_lingkup_item_id, tenant_id, request_lingkup_id,
        request_lingkup_item_nama, request_lingkup_item_spesifikasi,
        request_lingkup_item_qty, request_lingkup_item_satuan,
        request_lingkup_item_harga_satuan, request_lingkup_item_subtotal,
        request_lingkup_item_urutan, created_by, updated_by
    )
    SELECT item_id, v_instansi, lingkup_id, item_nama, spek, qty, satuan, harga, subtotal, 1, v_actor, v_actor
      FROM _s226_pr;

    INSERT INTO audit_log (
        tenant_id, audit_log_tipe_entitas, audit_log_id_entitas,
        audit_log_aksi, audit_log_aktor_user_id, audit_log_waktu
    )
    SELECT v_instansi, 'request', r.request_id, a.aksi,
           CASE WHEN a.aksi = 'approve' THEN v_approver ELSE v_actor END,
           CASE a.aksi
               WHEN 'insert' THEN r.dibuat + interval '5 minutes'
               WHEN 'submit' THEN r.dibuat + interval '1 day'
               ELSE r.disetujui
           END
      FROM _s226_pr r
     CROSS JOIN (VALUES ('insert'), ('submit'), ('approve')) AS a(aksi);

    -- ══════════════════════════════════════════════════════════
    -- B. Paket published
    -- ══════════════════════════════════════════════════════════
    INSERT INTO paket (
        paket_id, tenant_id, paket_kode, metode_id, evaluasi_metode_id, paket_pic_user_id,
        paket_judul, paket_deskripsi, paket_hps, paket_pagu, paket_tkdn, paket_status,
        organisasi_id, unit_id, tahun_anggaran, jenis_pengadaan_id, kategori, jenis_kontrak,
        lokasi, sumber_anggaran, kode_anggaran, paket_pola, paket_prioritas, paket_tender_ke,
        created_by, updated_by, approved_by, created_at, updated_at
    )
    SELECT p.paket_id, v_instansi, p.paket_kode, m.metode_id, m.evaluasi_metode_id, v_actor,
           p.judul, p.deskripsi, h.hps, round(h.hps * 1.05, 2), NULLIF(p.tkdn, 0), 'published',
           o.organisasi_id, p.org_kode, v_tahun,
           CASE WHEN p.jenis_kode = 'jasa' THEN v_jenis_jasa ELSE v_jenis_barang END,
           CASE WHEN p.jenis_kode = 'jasa' THEN 'Jasa' ELSE 'Barang' END,
           'harga-satuan', 'Kantor Pusat', 'RKAT ' || v_tahun_txt || ' - Operasional',
           'RKAT-' || v_tahun_txt || '-S226-' || lpad(p.idx::text, 2, '0'),
           CASE WHEN h.jml_pr > 1 THEN 'konsolidasi' ELSE 'pr_langsung' END,
           'Sedang', 1,
           v_actor, v_actor, v_approver, p.publish_at - interval '3 days', p.publish_at
      FROM _s226_paket p
      JOIN md_metode m ON m.metode_kode = p.metode_kode AND m.tenant_id = v_instansi
      LEFT JOIN organisasi o ON o.organisasi_kode = p.org_kode AND o.tenant_id = v_instansi
      JOIN (SELECT paket_idx, sum(subtotal) AS hps, count(*) AS jml_pr FROM _s226_pr GROUP BY paket_idx) h
        ON h.paket_idx = p.idx;

    INSERT INTO paket_detail (
        paket_id, tenant_id, paket_tanggal_mulai, paket_tanggal_selesai,
        paket_tanggal_publish, paket_kbli, created_by, updated_by, approved_by
    )
    SELECT paket_id, v_instansi, mulai, selesai, publish_at, ARRAY['62011'], v_actor, v_actor, v_approver
      FROM _s226_paket;

    -- Item paket (1 baris per item PR) + alokasi penuh dari PR sumber.
    CREATE TEMP TABLE _s226_item ON COMMIT DROP AS
    SELECT gen_random_uuid() AS paket_item_id, p.paket_id, r.*
      FROM _s226_pr r
      JOIN _s226_paket p ON p.idx = r.paket_idx;

    INSERT INTO paket_item (
        paket_item_id, tenant_id, paket_id, nama, spesifikasi,
        qty, satuan, harga_satuan, subtotal, urutan, created_by
    )
    SELECT paket_item_id, v_instansi, paket_id, item_nama, spek, qty, satuan, harga, subtotal,
           row_number() OVER (PARTITION BY paket_id ORDER BY idx), v_actor
      FROM _s226_item;

    INSERT INTO paket_item_source (
        tenant_id, paket_item_id, request_lingkup_item_id, qty_alokasi, nilai_alokasi, created_by
    )
    SELECT v_instansi, paket_item_id, item_id, qty, subtotal, v_actor
      FROM _s226_item;

    -- Tahap default metode, dijadwalkan berurutan mulai tanggal mulai paket.
    INSERT INTO paket_tahap (
        paket_tahap_id, tenant_id, paket_id, tahap_id, paket_tahap_urutan,
        paket_tahap_status, paket_tahap_mulai, paket_tahap_selesai,
        paket_tahap_wajib, created_by, updated_by
    )
    SELECT gen_random_uuid(), v_instansi, p.paket_id, mt.tahap_id, mt.metode_tahap_urutan,
           'pending',
           (p.mulai + ((mt.metode_tahap_urutan - 1) * 5))::timestamp,
           (p.mulai + (mt.metode_tahap_urutan * 5) - 1)::timestamp,
           mt.metode_tahap_wajib, v_actor, v_actor
      FROM _s226_paket p
      JOIN md_metode m ON m.metode_kode = p.metode_kode AND m.tenant_id = v_instansi
      JOIN md_metode_tahap mt
        ON mt.metode_id = m.metode_id AND mt.tenant_id = v_instansi AND mt.metode_tahap_default;

    INSERT INTO paket_persyaratan (tenant_id, paket_id, nama, wajib, dipilih, urutan, created_by)
    SELECT v_instansi, p.paket_id, s.nama, true, true, s.urutan, v_actor
      FROM _s226_paket p
     CROSS JOIN (VALUES (1, 'NIB / Izin Usaha'), (2, 'NPWP'), (3, 'Surat Penawaran')) AS s(urutan, nama);

    INSERT INTO paket_dokumen (
        tenant_id, paket_id, paket_dokumen_jenis, paket_dokumen_nama, paket_dokumen_nomor,
        paket_dokumen_tanggal, paket_dokumen_url, paket_dokumen_rahasia, paket_dokumen_akses,
        created_by, updated_by
    )
    SELECT v_instansi, p.paket_id, d.jenis, d.nama, d.kode || '-S226-' || lpad(p.idx::text, 2, '0'),
           (p.publish_at - interval '4 days')::date, '/storage/seed/lorem-ipsum.pdf',
           (d.jenis = 'hps'), d.akses, v_actor, v_actor
      FROM _s226_paket p
     CROSS JOIN (VALUES
        ('tor_kak', 'KAK / Spesifikasi Teknis', 'KAK', 'publish'),
        ('hps', 'Harga Perkiraan Sendiri', 'HPS', 'internal')
     ) AS d(jenis, nama, kode, akses);

    INSERT INTO paket_tim (tenant_id, paket_id, user_id, peran, created_by)
    SELECT v_instansi, paket_id, u.user_id, 'pengadaan', v_actor
      FROM _s226_paket
     CROSS JOIN (SELECT DISTINCT x AS user_id FROM unnest(ARRAY[v_actor, v_approver]) x) u;

    -- Vendor undangan: 0 untuk tender umum; N penyedia pertama untuk terbatas/langsung.
    INSERT INTO paket_vendor (tenant_id, paket_id, vendor_id, created_by)
    SELECT v_instansi, p.paket_id, v.vendor_id, v_actor
      FROM _s226_paket p
      CROSS JOIN LATERAL unnest(v_vend) WITH ORDINALITY AS v(vendor_id, ord)
     WHERE p.vendor_n > 0 AND v.ord <= p.vendor_n;

    INSERT INTO paket_status_history (tenant_id, paket_id, status_dari, status_ke, user_id, catatan, created_at)
    SELECT v_instansi, p.paket_id, h.dari, h.ke, CASE WHEN h.ke = 'disetujui' THEN v_approver ELSE v_actor END,
           h.catatan, p.publish_at - h.offset_hari * interval '1 day'
      FROM _s226_paket p
     CROSS JOIN (VALUES
        (NULL, 'draft', 'Dibentuk dari Purchase Request disetujui', 4),
        ('draft', 'pending', 'Diajukan untuk persetujuan', 3),
        ('pending', 'disetujui', 'Disetujui pejabat', 2),
        ('disetujui', 'published', 'Paket diumumkan (seed S226)', 0)
     ) AS h(dari, ke, catatan, offset_hari);

    INSERT INTO audit_log (
        tenant_id, audit_log_tipe_entitas, audit_log_id_entitas,
        audit_log_aksi, audit_log_aktor_user_id, audit_log_waktu
    )
    SELECT v_instansi, 'paket', p.paket_id, a.aksi, v_actor, p.publish_at - a.offset_hari * interval '1 day'
      FROM _s226_paket p
     CROSS JOIN (VALUES ('insert', 4), ('publish', 0)) AS a(aksi, offset_hari);

    SELECT count(*) INTO v_n FROM paket WHERE paket_kode LIKE 'PKT-' || v_tahun_txt || '-S226-%';
    RAISE NOTICE '226: seed selesai — % paket published S226, 6 PR S226 (schema %).', v_n, v_schema;
END $$;
