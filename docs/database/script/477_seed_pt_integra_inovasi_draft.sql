-- =============================================================================
-- 477 — Kelengkapan draf PT Integra Inovasi (VND-0003)
--
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten lewat nomor SEED-477 / NIB 13 digit.
--   bash ./script/run-pg-sql.sh docs/database/script/477_seed_pt_integra_inovasi_draft.sql
--
-- Status penyedia menjadi draft. Tidak diajukan. Berkas memakai salinan
-- docs/seed data.pdf di /storage/vendor/{vendor_id}/ dengan nama berkas berbeda.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_instansi uuid;
    v_vendor uuid;
    v_actor text;
    v_base text;
    v_type uuid;
    v_req uuid;
    v_doc uuid;
    v_instance text;
    r record;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;
    EXECUTE format('SET search_path TO %I', v_schema);

    SELECT instansi_id INTO v_instansi FROM instansi WHERE instansi_kode = '1' LIMIT 1;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Instansi kode 1 tidak ditemukan.';
    END IF;

    SELECT vendor_id INTO v_vendor
    FROM vendor
    WHERE instansi_id = v_instansi AND vendor_kode = 'VND-0003';
    IF v_vendor IS NULL THEN
        RAISE EXCEPTION 'Penyedia VND-0003 tidak ditemukan.';
    END IF;

    SELECT vu.user_id INTO v_actor
    FROM vendor_user vu
    WHERE vu.vendor_id = v_vendor AND vu.vendor_user_utama
    ORDER BY vu.created_at
    LIMIT 1;
    IF v_actor IS NULL THEN
        SELECT user_id INTO v_actor FROM fw_users ORDER BY user_id LIMIT 1;
    END IF;

    v_base := '/storage/vendor/' || v_vendor::text;

    UPDATE vendor
    SET vendor_status = 'draft',
        approved_by = NULL,
        vendor_telp = '021-57952000',
        vendor_fax = '021-57952001',
        vendor_wa = '081212340000',
        vendor_web = 'https://integra.id',
        vendor_npwp_nama = 'PT Integra Inovasi Indonesia',
        vendor_npwp_alamat = 'Jl. Jenderal Sudirman Kav. 52-53, Setiabudi, Jakarta Selatan',
        vendor_pkp = true,
        vendor_alamat = 'Jl. Jenderal Sudirman Kav. 52-53',
        vendor_provinsi = 'DKI Jakarta',
        vendor_kabupaten = 'Jakarta Selatan',
        vendor_kecamatan = 'Setiabudi',
        vendor_kode_pos = '12190',
        vendor_kantor_pusat = true,
        updated_by = v_actor,
        updated_at = now()
    WHERE vendor_id = v_vendor;

    UPDATE fw_users
    SET no_hp = '081212340000',
        updated_at = now()
    WHERE user_id = v_actor
      AND COALESCE(btrim(no_hp), '') = '';

    INSERT INTO vendor_detail (
        vendor_id, instansi_id, vendor_nib, vendor_bidang_usaha, vendor_wilayah_layanan,
        vendor_kbli, vendor_akta_url, created_by, updated_by
    ) VALUES (
        v_vendor, v_instansi, '8120309876543',
        'Aktivitas pemrograman komputer',
        'DKI Jakarta',
        ARRAY['62019', '62011']::varchar[],
        v_base || '/akta-pendirian.pdf',
        v_actor, v_actor
    )
    ON CONFLICT (vendor_id) DO UPDATE
    SET vendor_nib = EXCLUDED.vendor_nib,
        vendor_bidang_usaha = EXCLUDED.vendor_bidang_usaha,
        vendor_wilayah_layanan = EXCLUDED.vendor_wilayah_layanan,
        vendor_kbli = EXCLUDED.vendor_kbli,
        vendor_akta_url = EXCLUDED.vendor_akta_url,
        updated_by = EXCLUDED.updated_by,
        updated_at = now();

    INSERT INTO vendor_alamat (
        instansi_id, vendor_id, vendor_alamat_tipe, jalan, kota, kabupaten, provinsi,
        negara, kode_pos, created_by, updated_by
    ) VALUES (
        v_instansi, v_vendor, 'kantor',
        'Jl. Jenderal Sudirman Kav. 52-53',
        'Jakarta Selatan', 'Jakarta Selatan', 'DKI Jakarta',
        'ID', '12190', v_actor, v_actor
    )
    ON CONFLICT (vendor_id, vendor_alamat_tipe) DO UPDATE
    SET jalan = EXCLUDED.jalan,
        kota = EXCLUDED.kota,
        kabupaten = EXCLUDED.kabupaten,
        provinsi = EXCLUDED.provinsi,
        kode_pos = EXCLUDED.kode_pos,
        updated_by = EXCLUDED.updated_by,
        updated_at = now();

    INSERT INTO vendor_pengurus (
        instansi_id, vendor_id, nama, jenis_kepemilikan, kewarganegaraan, no_identitas,
        jabatan, alamat, saham, is_owner, lampiran_url, created_by, updated_by
    )
    SELECT v_instansi, v_vendor, x.nama, 'Perorangan', 'WNI', x.nik,
           x.jabatan, 'Jakarta Selatan', x.saham, x.pemilik, v_base || '/ktp-pengurus.pdf', v_actor, v_actor
    FROM (VALUES
        ('Budi Santoso', '3174011501800001', 'Direktur Utama', 60.00, true),
        ('Siti Rahma', '3174015202850002', 'Komisaris', 40.00, true)
    ) AS x(nama, nik, jabatan, saham, pemilik)
    WHERE NOT EXISTS (
        SELECT 1 FROM vendor_pengurus p
        WHERE p.vendor_id = v_vendor AND p.nama = x.nama
    );

    INSERT INTO vendor_bank (
        instansi_id, vendor_id, nomor_rekening, nama_bank, pemilik, cabang, created_by, updated_by
    )
    SELECT v_instansi, v_vendor, '1230004567890', 'Bank Mandiri',
           'PT Integra Inovasi Indonesia', 'Jakarta Sudirman', v_actor, v_actor
    WHERE NOT EXISTS (
        SELECT 1 FROM vendor_bank b
        WHERE b.vendor_id = v_vendor AND b.nomor_rekening = '1230004567890'
    );

    INSERT INTO vendor_pengalaman (
        instansi_id, vendor_id, nama_kontrak, no_spk, tgl_mulai, tgl_akhir, tgl_serah_terima,
        nilai, kategori, tahun_selesai, alamat, negara, provinsi, kabupaten, instansi,
        uraian, ruang_lingkup, klasifikasi, lampiran_url, created_by, updated_by
    )
    SELECT v_instansi, v_vendor,
           'Pengembangan Sistem E-Procurement',
           'SPK-477/IT/2024',
           DATE '2024-02-01', DATE '2024-11-30', DATE '2024-12-15',
           1500000000, 'Jasa Lainnya', 2024,
           'Jl. Jenderal Sudirman Kav. 52-53', 'ID', 'DKI Jakarta', 'Jakarta Selatan',
           'PT Integra Inovasi Indonesia',
           'Pembangunan aplikasi pengadaan barang dan jasa.',
           'Analisis, pengembangan, dan pendampingan penggunaan.',
           '["Jasa Lainnya"]'::jsonb,
           v_base || '/pengalaman.pdf',
           v_actor, v_actor
    WHERE NOT EXISTS (
        SELECT 1 FROM vendor_pengalaman e
        WHERE e.vendor_id = v_vendor AND e.nama_kontrak = 'Pengembangan Sistem E-Procurement'
    );

    -- NIB yang sudah ada dikembalikan ke draf dan dilengkapi nomor 13 digit plus berkas.
    UPDATE vendor_dokumen
    SET vendor_dokumen_jenis = 'NIB',
        vendor_dokumen_kategori = 'nib',
        vendor_dokumen_nomor = '8120309876543',
        vendor_dokumen_url = v_base || '/nib.pdf',
        vendor_dokumen_pemberi = 'OSS',
        vendor_dokumen_tgl_terbit = DATE '2024-03-15',
        vendor_dokumen_berlaku_sampai = DATE '2027-12-31',
        vendor_dokumen_keterangan = 'SEED-477',
        review_status = 'draft',
        sumber = 'profile',
        approved_by = NULL,
        updated_by = v_actor,
        updated_at = now()
    WHERE vendor_id = v_vendor
      AND vendor_dokumen_kategori = 'nib';

    UPDATE vendor_requirement vr
    SET approved_version_id = NULL,
        updated_by = v_actor,
        updated_at = now()
    FROM vendor_dokumen d
    WHERE d.vendor_id = v_vendor
      AND d.vendor_dokumen_kategori = 'nib'
      AND d.vendor_requirement_id = vr.vendor_requirement_id;

    CREATE TEMP TABLE seed_doc (
        type_kode text,
        kategori text,
        jenis text,
        nomor text,
        period_key text,
        berlaku date,
        pemberi text,
        file_name text,
        tgl_terbit date
    ) ON COMMIT DROP;

    INSERT INTO seed_doc VALUES
        ('AKTA_PENDIRIAN', 'akta', 'Akta Pendirian', '15', NULL, NULL, 'Notaris Andi Wijaya, S.H.', 'akta-pendirian.pdf', DATE '2018-04-12'),
        ('AKTA_PERUBAHAN', 'akta', 'Akta Perubahan', '08', NULL, NULL, 'Notaris Andi Wijaya, S.H.', 'akta-perubahan.pdf', DATE '2023-06-20'),
        ('AKTA_AHU', 'akta', 'Pengesahan AHU', 'AHU-0045678.AH.01.01.2024', NULL, NULL, 'Kementerian Hukum', 'ahu.pdf', DATE '2024-01-08'),
        ('IZIN', 'izin', 'Izin Usaha', 'SIUP-477-001', NULL, DATE '2027-12-31', 'Pemerintah Kota Jakarta Selatan', 'izin-usaha.pdf', DATE '2024-05-02'),
        ('LAP_PAJAK', 'pajak', 'SPT Masa Oktober 2025', 'SPT-2025-10', '2025-10', NULL, 'Direktorat Jenderal Pajak', 'spt-2025-10.pdf', DATE '2025-11-10'),
        ('LAP_PAJAK', 'pajak', 'SPT Masa November 2025', 'SPT-2025-11', '2025-11', NULL, 'Direktorat Jenderal Pajak', 'spt-2025-11.pdf', DATE '2025-12-10'),
        ('LAP_PAJAK', 'pajak', 'SPT Masa Desember 2025', 'SPT-2025-12', '2025-12', NULL, 'Direktorat Jenderal Pajak', 'spt-2025-12.pdf', DATE '2026-01-10'),
        ('LAP_KEUANGAN', 'keuangan', 'Laporan Keuangan Oktober 2025', 'LK-2025-10', '2025-10', NULL, 'PT Integra Inovasi Indonesia', 'lk-2025-10.pdf', DATE '2025-11-05'),
        ('LAP_KEUANGAN', 'keuangan', 'Laporan Keuangan November 2025', 'LK-2025-11', '2025-11', NULL, 'PT Integra Inovasi Indonesia', 'lk-2025-11.pdf', DATE '2025-12-05'),
        ('LAP_KEUANGAN', 'keuangan', 'Laporan Keuangan Desember 2025', 'LK-2025-12', '2025-12', NULL, 'PT Integra Inovasi Indonesia', 'lk-2025-12.pdf', DATE '2026-01-05');

    FOR r IN SELECT * FROM seed_doc LOOP
        IF EXISTS (
            SELECT 1 FROM vendor_dokumen
            WHERE vendor_id = v_vendor AND vendor_dokumen_nomor = r.nomor
        ) THEN
            CONTINUE;
        END IF;

        SELECT vendor_requirement_type_id INTO v_type
        FROM vendor_requirement_type
        WHERE instansi_id = v_instansi AND kode = r.type_kode;
        IF v_type IS NULL THEN
            RAISE NOTICE '477: jenis % tidak ada, berkas % dilewati.', r.type_kode, r.nomor;
            CONTINUE;
        END IF;

        v_doc := gen_random_uuid();
        IF r.period_key IS NOT NULL THEN
            v_instance := r.period_key;
        ELSIF r.type_kode IN ('IZIN', 'AKTA_PERUBAHAN') THEN
            v_instance := v_doc::text;
        ELSE
            v_instance := NULL;
        END IF;

        SELECT vendor_requirement_id INTO v_req
        FROM vendor_requirement
        WHERE vendor_id = v_vendor
          AND vendor_requirement_type_id = v_type
          AND instance_key IS NOT DISTINCT FROM v_instance;

        IF v_req IS NULL THEN
            v_req := gen_random_uuid();
            INSERT INTO vendor_requirement (
                vendor_requirement_id, instansi_id, vendor_id, vendor_requirement_type_id,
                instance_key, latest_version_id, approved_version_id, created_by, updated_by
            ) VALUES (
                v_req, v_instansi, v_vendor, v_type,
                v_instance, v_doc, NULL, v_actor, v_actor
            );
        ELSE
            UPDATE vendor_requirement
            SET latest_version_id = v_doc,
                approved_version_id = NULL,
                updated_by = v_actor,
                updated_at = now()
            WHERE vendor_requirement_id = v_req;
        END IF;

        INSERT INTO vendor_dokumen (
            vendor_dokumen_id, instansi_id, vendor_id, vendor_dokumen_jenis, vendor_dokumen_kategori,
            vendor_dokumen_nomor, vendor_dokumen_url, vendor_dokumen_pemberi, vendor_dokumen_tgl_terbit,
            vendor_dokumen_berlaku_sampai, vendor_dokumen_keterangan, vendor_requirement_id, requirement_type_id,
            versi, review_status, sumber, period_key, created_by, updated_by
        ) VALUES (
            v_doc, v_instansi, v_vendor, r.jenis, r.kategori,
            r.nomor, v_base || '/' || r.file_name, r.pemberi, r.tgl_terbit,
            r.berlaku, 'SEED-477', v_req, v_type,
            1, 'draft', 'profile', r.period_key, v_actor, v_actor
        );
    END LOOP;

    RAISE NOTICE '477: kelengkapan draf PT Integra Inovasi siap (VND-0003).';
END $$;
