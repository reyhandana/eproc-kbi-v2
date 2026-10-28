-- =============================================================================
-- 167 — Seed dummy: 6 penyedia lengkap + akun login (untuk uji alur pengadaan)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: akun `integra` punya password (hash disalin, seperti 124), grup `vendor`, tenant uji
-- Isi:
--   vendor   Alfa/Beta (sudah ada, dilengkapi) + Gamma, Delta, Epsilon (aktif) + Zeta (pending)
--   akun     dummy.vendor-alfa|beta|gamma|delta|epsilon|zeta  (password = password `integra`, grup `vendor`)
--   profil   vendor_detail (NIB, KBLI), dokumen (NIB/SIUP/Akta), pengurus, rekening, alamat, pengalaman, verifikasi
-- KBLI: Alfa 62011+62021 · Beta 62011 · Gamma 62011+47411 · Delta 41011 (sengaja TIDAK cocok paket TI) · Epsilon 62011 · Zeta 62011
-- Idempoten (cek per kunci). Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/167_seed_dummy_penyedia.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_config_tenant uuid := 'a19e0000-0000-4000-8000-000000000001';
    v_hash text;
    v_actor text;
    r record;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    SELECT password INTO v_hash FROM fw_users WHERE username = 'integra';
    IF v_hash IS NULL OR v_hash = '' THEN
        RAISE EXCEPTION 'Akun integra tidak ditemukan / tanpa password di schema %.', v_schema;
    END IF;

    SELECT user_id INTO v_actor FROM fw_users WHERE username = 'dummy.staf-tdr';
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Akun dummy.staf-tdr tidak ditemukan (jalankan seed akun dummy 120 terlebih dahulu).';
    END IF;

    FOR r IN
        SELECT * FROM (VALUES
            (1, 'a19e0010-0000-4000-8000-000000000001'::uuid, 'alfa',    'PT Vendor Alfa MVP',  'active',  ARRAY['62011','62021'], 'Jakarta',   '0123456780000001'),
            (2, 'a19e0010-0000-4000-8000-000000000002'::uuid, 'beta',    'PT Vendor Beta MVP',  'active',  ARRAY['62011'],         'Bandung',   '0123456780000002'),
            (3, 'a19e0010-0000-4000-8000-000000000003'::uuid, 'gamma',   'PT Gamma Teknologi',  'active',  ARRAY['62011','47411'], 'Surabaya',  '0123456780000003'),
            (4, 'a19e0010-0000-4000-8000-000000000004'::uuid, 'delta',   'CV Delta Konstruksi', 'active',  ARRAY['41011'],         'Semarang',  '0123456780000004'),
            (5, 'a19e0010-0000-4000-8000-000000000005'::uuid, 'epsilon', 'PT Epsilon Solusi',   'active',  ARRAY['62011'],         'Yogyakarta','0123456780000005'),
            (6, 'a19e0010-0000-4000-8000-000000000006'::uuid, 'zeta',    'PT Zeta Mandiri',     'pending', ARRAY['62011'],         'Medan',     '0123456780000006')
        ) AS t(no, vid, kunci, nama, status, kbli, kota, nib)
    LOOP
        -- ── Vendor (yang sudah ada hanya dilengkapi isian kosong) ──
        INSERT INTO vendor (vendor_id, instansi_id, vendor_nama, vendor_kode, vendor_tipe, vendor_status, vendor_email, vendor_telp, vendor_npwp,
                            vendor_alamat, vendor_kabupaten, vendor_provinsi, vendor_kategori, created_by, updated_by)
        VALUES (r.vid, v_instansi, r.nama, 'VND-01' || lpad(r.no::text, 2, '0'), 'badan', r.status, 'vendor.' || r.kunci || '@dummy.test',
                '021-555-01' || lpad(r.no::text, 2, '0'), '01.234.567.' || r.no || '-001.000',
                'Jl. Contoh No. ' || r.no || ', ' || r.kota, r.kota, 'Indonesia', ARRAY['Barang','Jasa Lainnya'], v_actor, v_actor)
        ON CONFLICT (vendor_id) DO UPDATE
            SET vendor_email    = COALESCE(vendor.vendor_email, EXCLUDED.vendor_email),
                vendor_telp     = COALESCE(vendor.vendor_telp, EXCLUDED.vendor_telp),
                vendor_npwp     = COALESCE(vendor.vendor_npwp, EXCLUDED.vendor_npwp),
                vendor_alamat   = COALESCE(vendor.vendor_alamat, EXCLUDED.vendor_alamat),
                vendor_kabupaten = COALESCE(vendor.vendor_kabupaten, EXCLUDED.vendor_kabupaten);

        INSERT INTO vendor_detail (vendor_id, instansi_id, vendor_nib, vendor_kbli, vendor_bidang_usaha, vendor_wilayah_layanan, created_by, updated_by)
        VALUES (r.vid, v_instansi, r.nib, r.kbli, 'Teknologi Informasi & Jasa', 'Nasional', v_actor, v_actor)
        ON CONFLICT (vendor_id) DO UPDATE
            SET vendor_nib = COALESCE(vendor_detail.vendor_nib, EXCLUDED.vendor_nib),
                vendor_kbli = EXCLUDED.vendor_kbli,
                vendor_bidang_usaha = COALESCE(vendor_detail.vendor_bidang_usaha, EXCLUDED.vendor_bidang_usaha);

        -- ── Akun login + grup vendor + keterkaitan ──
        INSERT INTO fw_users (user_id, username, password, nama, email, active, isadmin, meta, created_at, updated_at)
        SELECT substr(md5('dummy-a:vendor-' || r.kunci) || md5('dummy-b:vendor-' || r.kunci), 1, 40),
               'dummy.vendor-' || r.kunci, v_hash, 'Admin ' || r.nama, 'vendor.' || r.kunci || '@dummy.test', 1, 0,
               json_build_object('tenant_id', v_tenant::text), NOW(), NOW()
        WHERE NOT EXISTS (SELECT 1 FROM fw_users u WHERE u.username = 'dummy.vendor-' || r.kunci);

        INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
        SELECT 'vendor', u.user_id, NOW(), NOW() FROM fw_users u
         WHERE u.username = 'dummy.vendor-' || r.kunci
           AND EXISTS (SELECT 1 FROM fw_groups WHERE group_id = 'vendor')
           AND NOT EXISTS (SELECT 1 FROM fw_group_has_users g WHERE g.group_id = 'vendor' AND g.user_id = u.user_id);

        INSERT INTO vendor_user (instansi_id, vendor_id, user_id, vendor_user_peran, vendor_user_utama, created_by)
        SELECT v_instansi, r.vid, u.user_id, 'pic', true, v_actor FROM fw_users u
         WHERE u.username = 'dummy.vendor-' || r.kunci
           AND NOT EXISTS (SELECT 1 FROM vendor_user x WHERE x.vendor_id = r.vid AND x.user_id = u.user_id);

        -- ── Verifikasi ──
        INSERT INTO vendor_verifikasi (instansi_id, vendor_id, vendor_verifikasi_model, vendor_verifikasi_status, vendor_verifikasi_alasan, created_by)
        SELECT v_instansi, r.vid, 'drt_simple', CASE WHEN r.status = 'active' THEN 'approved' ELSE 'pending' END,
               CASE WHEN r.status = 'active' THEN 'Data uji: dokumen lengkap' ELSE NULL END, v_actor
         WHERE NOT EXISTS (SELECT 1 FROM vendor_verifikasi x WHERE x.vendor_id = r.vid);

        -- ── Dokumen profil (NIB / izin / akta) ──
        INSERT INTO vendor_dokumen (instansi_id, vendor_id, vendor_dokumen_jenis, vendor_dokumen_kategori, vendor_dokumen_nomor, vendor_dokumen_pemberi,
                                    vendor_dokumen_tgl_terbit, vendor_dokumen_berlaku_sampai, vendor_dokumen_keterangan, created_by)
        SELECT v_instansi, r.vid, d.jenis, d.kategori, d.nomor_prefix || r.no, d.pemberi,
               (current_date - interval '400 days')::date, (current_date + interval '700 days')::date, 'Data uji', v_actor
          FROM (VALUES ('NIB', 'nib', 'NIB-', 'OSS RBA'), ('SIUP', 'izin', 'SIUP-', 'Dinas Penanaman Modal'), ('AKTA PENDIRIAN', 'akta', 'AKTA-', 'Notaris Contoh')) AS d(jenis, kategori, nomor_prefix, pemberi)
         WHERE NOT EXISTS (SELECT 1 FROM vendor_dokumen x WHERE x.vendor_id = r.vid AND x.vendor_dokumen_jenis = d.jenis);

        -- ── Pengurus, rekening, alamat, pengalaman ──
        INSERT INTO vendor_pengurus (instansi_id, vendor_id, nama, jabatan, jenis_kepemilikan, kewarganegaraan, no_identitas, is_owner, created_by)
        SELECT v_instansi, r.vid, 'Direktur ' || initcap(r.kunci), 'Direktur Utama', 'perorangan', 'WNI', '3174' || lpad(r.no::text, 12, '0'), true, v_actor
         WHERE NOT EXISTS (SELECT 1 FROM vendor_pengurus x WHERE x.vendor_id = r.vid);
        INSERT INTO vendor_bank (instansi_id, vendor_id, nomor_rekening, nama_bank, pemilik, cabang, created_by)
        SELECT v_instansi, r.vid, '1234500' || r.no, 'Bank Contoh', r.nama, 'KCP ' || r.kota, v_actor
         WHERE NOT EXISTS (SELECT 1 FROM vendor_bank x WHERE x.vendor_id = r.vid);
        INSERT INTO vendor_alamat (instansi_id, vendor_id, vendor_alamat_tipe, jalan, kota, kabupaten, provinsi, negara, kode_pos, created_by)
        SELECT v_instansi, r.vid, 'kantor', 'Jl. Contoh No. ' || r.no, r.kota, r.kota, 'Indonesia', 'Indonesia', '1' || lpad(r.no::text, 4, '0'), v_actor
         WHERE NOT EXISTS (SELECT 1 FROM vendor_alamat x WHERE x.vendor_id = r.vid AND x.vendor_alamat_tipe = 'kantor');
        INSERT INTO vendor_pengalaman (instansi_id, vendor_id, nama_kontrak, no_spk, tgl_mulai, tgl_akhir, nilai, kategori, tahun_selesai, instansi, uraian, created_by)
        SELECT v_instansi, r.vid, 'Pengadaan Perangkat TI ' || initcap(r.kunci), 'SPK/' || r.no || '/2025', date '2025-01-10', date '2025-06-30',
               250000000 + r.no * 25000000, 'Barang', 2025, 'Instansi Contoh', 'Data uji pengalaman', v_actor
         WHERE NOT EXISTS (SELECT 1 FROM vendor_pengalaman x WHERE x.vendor_id = r.vid);
    END LOOP;

    RAISE NOTICE '167: seed penyedia dummy selesai (schema %).', v_schema;
END $$;
