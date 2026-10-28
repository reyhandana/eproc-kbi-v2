-- =============================================================================
-- 353 — Seed data vendor + pasangkan ke user login
--
-- 1) 10 vendor tipe badan (nama PT) dipasangkan ke user:
--    maju, nusantara, cahaya, rezeki, bintang, mandiri, sejahtera, prima, teknik, mitra
-- 2) 1 contoh vendor perorangan + user login:
--    username=bambang · nama=Bambang Sutrisno · password=eproc2026 · grup vendor
--
-- Isi: vendor, vendor_detail, vendor_verifikasi (approved), vendor_user (pic utama)
-- Idempoten. Prasyarat: skrip 352 (10 user PT) sudah jalan.
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
--   ./script/run-pg-sql.sh docs/database/script/353_seed_vendor_data_pair_users.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_config_tenant uuid := 'a19e0000-0000-4000-8000-000000000001';
    v_actor text;
    v_password text := '$2b$10$gvTnIXTpzAbSdInLL4ua9O.8NaJOeIAJbLpNt1Tc/d6VHGOXODt7a';
    v_vendor_ins int := 0;
    v_pair int := 0;
    v_user_ins int := 0;
    r record;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format('SET search_path TO %I', v_schema);

    SELECT user_id INTO v_actor FROM fw_users WHERE lower(username) = 'said' LIMIT 1;
    IF v_actor IS NULL THEN
        SELECT user_id INTO v_actor FROM fw_users WHERE lower(username) = 'admin_system' LIMIT 1;
    END IF;
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Tidak ada aktor said/admin_system untuk created_by.';
    END IF;

    -- ── 10 badan (PT) ──
    FOR r IN
        SELECT * FROM (VALUES
            (1,  'a19e0020-0000-4000-8000-000000000001'::uuid, 'maju',      'PT Maju Bersama',    'Jakarta',    '62011'),
            (2,  'a19e0020-0000-4000-8000-000000000002'::uuid, 'nusantara', 'PT Nusantara Jaya',  'Bandung',    '62011'),
            (3,  'a19e0020-0000-4000-8000-000000000003'::uuid, 'cahaya',    'PT Cahaya Abadi',    'Surabaya',   '62021'),
            (4,  'a19e0020-0000-4000-8000-000000000004'::uuid, 'rezeki',    'PT Sumber Rezeki',   'Semarang',   '62011'),
            (5,  'a19e0020-0000-4000-8000-000000000005'::uuid, 'bintang',   'PT Bintang Timur',   'Medan',      '47411'),
            (6,  'a19e0020-0000-4000-8000-000000000006'::uuid, 'mandiri',   'PT Karya Mandiri',   'Makassar',   '62011'),
            (7,  'a19e0020-0000-4000-8000-000000000007'::uuid, 'sejahtera', 'PT Sejahtera Abadi', 'Yogyakarta', '62011'),
            (8,  'a19e0020-0000-4000-8000-000000000008'::uuid, 'prima',     'PT Prima Solusi',    'Denpasar',   '62021'),
            (9,  'a19e0020-0000-4000-8000-000000000009'::uuid, 'teknik',    'PT Global Teknik',   'Palembang',  '41011'),
            (10, 'a19e0020-0000-4000-8000-000000000010'::uuid, 'mitra',     'PT Mitra Utama',     'Balikpapan', '62011')
        ) AS t(no, vid, username, nama, kota, kbli)
    LOOP
        IF NOT EXISTS (SELECT 1 FROM fw_users u WHERE lower(u.username) = lower(r.username)) THEN
            RAISE EXCEPTION 'User login % belum ada. Jalankan skrip 352 dulu.', r.username;
        END IF;

        INSERT INTO vendor (vendor_id, instansi_id, vendor_nama, vendor_kode, vendor_tipe, vendor_status,
            vendor_email, vendor_telp, vendor_npwp, vendor_npwp_nama,
            vendor_alamat, vendor_kabupaten, vendor_provinsi, vendor_kategori,
            vendor_sumber, vendor_kantor_pusat, vendor_pkp,
            vendor_pic_nama, vendor_pic_email, vendor_pic_telp,
            created_by, updated_by
        ) VALUES (
            r.vid, v_instansi, r.nama, 'VND-02' || lpad(r.no::text, 2, '0'), 'badan', 'active',
            r.username || '@eproc.local', '021-700-' || lpad(r.no::text, 4, '0'),
            '10.20.30.' || lpad(r.no::text, 2, '0') || '-001.000', r.nama,
            'Jl. Industri No. ' || r.no || ', ' || r.kota, r.kota, 'Indonesia',
            ARRAY['Barang', 'Jasa Lainnya'],
            'admin', true, true,
            'PIC ' || r.nama, r.username || '@eproc.local', '0812' || lpad((10000000 + r.no)::text, 8, '0'),
            v_actor, v_actor
        )
        ON CONFLICT (vendor_id) DO UPDATE
            SET vendor_nama = EXCLUDED.vendor_nama,
                vendor_status = 'active',
                vendor_email = EXCLUDED.vendor_email,
                vendor_telp = EXCLUDED.vendor_telp,
                vendor_npwp = EXCLUDED.vendor_npwp,
                vendor_alamat = EXCLUDED.vendor_alamat,
                vendor_kabupaten = EXCLUDED.vendor_kabupaten,
                updated_by = EXCLUDED.updated_by,
                updated_at = NOW();

        IF FOUND THEN
            NULL; -- ON CONFLICT always FOUND in PG for INSERT...ON CONFLICT
        END IF;
        v_vendor_ins := v_vendor_ins + 1;

        INSERT INTO vendor_detail (vendor_id, instansi_id, vendor_nib, vendor_kbli, vendor_bidang_usaha,
            vendor_wilayah_layanan, created_by, updated_by
        ) VALUES (
            r.vid, v_instansi,
            '0123456790' || lpad(r.no::text, 6, '0'),
            ARRAY[r.kbli],
            'Pengadaan barang/jasa',
            'Nasional',
            v_actor, v_actor
        )
        ON CONFLICT (vendor_id) DO UPDATE
            SET vendor_nib = COALESCE(vendor_detail.vendor_nib, EXCLUDED.vendor_nib),
                vendor_kbli = EXCLUDED.vendor_kbli,
                vendor_bidang_usaha = COALESCE(vendor_detail.vendor_bidang_usaha, EXCLUDED.vendor_bidang_usaha),
                updated_at = NOW();

        INSERT INTO vendor_verifikasi (
            instansi_id, vendor_id, vendor_verifikasi_model, vendor_verifikasi_status,
            vendor_verifikasi_alasan, created_by
        )
        SELECT v_instansi, r.vid, 'drt_simple', 'approved', 'Seed 353: vendor aktif', v_actor
        WHERE NOT EXISTS (SELECT 1 FROM vendor_verifikasi x WHERE x.vendor_id = r.vid);

        INSERT INTO vendor_user (instansi_id, vendor_id, user_id, vendor_user_peran, vendor_user_utama, created_by)
        SELECT v_instansi, r.vid, u.user_id, 'pic', true, v_actor
        FROM fw_users u
        WHERE lower(u.username) = lower(r.username)
          AND NOT EXISTS (
              SELECT 1 FROM vendor_user x WHERE x.vendor_id = r.vid AND x.user_id = u.user_id
          );
        IF FOUND THEN
            v_pair := v_pair + 1;
        END IF;
    END LOOP;

    -- ── 1 perorangan ──
    INSERT INTO fw_users (
        user_id, username, password, nama, email,
        active, isadmin, meta, created_at, updated_at
    )
    SELECT
        substr(md5('seed-a:bambang') || md5('seed-b:bambang'), 1, 40),
        'bambang',
        v_password,
        'Bambang Sutrisno',
        'bambang@eproc.local',
        1, 0,
        json_build_object('seed', '353', 'group_id', 'vendor', 'vendor_tipe', 'perorangan'),
        NOW(), NOW()
    WHERE NOT EXISTS (SELECT 1 FROM fw_users u WHERE lower(u.username) = 'bambang');
    GET DIAGNOSTICS v_user_ins = ROW_COUNT;

    UPDATE fw_users
    SET nama = 'Bambang Sutrisno',
        email = 'bambang@eproc.local',
        password = v_password,
        updated_at = NOW()
    WHERE lower(username) = 'bambang';

    INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
    SELECT 'vendor', u.user_id, NOW(), NOW()
    FROM fw_users u
    WHERE lower(u.username) = 'bambang'
      AND EXISTS (SELECT 1 FROM fw_groups g WHERE g.group_id = 'vendor')
      AND NOT EXISTS (
          SELECT 1 FROM fw_group_has_users x
          WHERE x.group_id = 'vendor' AND x.user_id = u.user_id
      );

    INSERT INTO vendor (vendor_id, instansi_id, vendor_nama, vendor_kode, vendor_tipe, vendor_status,
        vendor_email, vendor_telp, vendor_npwp, vendor_npwp_nama,
        vendor_alamat, vendor_kabupaten, vendor_provinsi, vendor_kategori,
        vendor_sumber, vendor_kantor_pusat, vendor_pkp,
        vendor_pic_nama, vendor_pic_email, vendor_pic_telp,
        created_by, updated_by
    ) VALUES (
        'a19e0020-0000-4000-8000-000000000011'::uuid,
        v_instansi,
        'Bambang Sutrisno',
        'VND-0211',
        'perorangan',
        'active',
        'bambang@eproc.local',
        '081234567890',
        '15.500.123.4-501.000',
        'Bambang Sutrisno',
        'Jl. Melati No. 12, Depok',
        'Depok',
        'Jawa Barat',
        ARRAY['Jasa Lainnya'],
        'admin',
        true,
        false,
        'Bambang Sutrisno',
        'bambang@eproc.local',
        '081234567890',
        v_actor,
        v_actor
    )
    ON CONFLICT (vendor_id) DO UPDATE
        SET vendor_nama = EXCLUDED.vendor_nama,
            vendor_tipe = 'perorangan',
            vendor_status = 'active',
            vendor_email = EXCLUDED.vendor_email,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW();

    INSERT INTO vendor_detail (vendor_id, instansi_id, vendor_nib, vendor_kbli, vendor_bidang_usaha,
        vendor_wilayah_layanan, created_by, updated_by
    ) VALUES (
        'a19e0020-0000-4000-8000-000000000011'::uuid,
        v_instansi,
        NULL,
        ARRAY['62011'],
        'Jasa perorangan / tenaga ahli',
        'Jabodetabek',
        v_actor, v_actor
    )
    ON CONFLICT (vendor_id) DO UPDATE
        SET vendor_bidang_usaha = EXCLUDED.vendor_bidang_usaha,
            vendor_kbli = EXCLUDED.vendor_kbli,
            updated_at = NOW();

    INSERT INTO vendor_verifikasi (
        instansi_id, vendor_id, vendor_verifikasi_model, vendor_verifikasi_status,
        vendor_verifikasi_alasan, created_by
    )
    SELECT v_instansi, 'a19e0020-0000-4000-8000-000000000011'::uuid,
           'drt_simple', 'approved', 'Seed 353: contoh perorangan', v_actor
    WHERE NOT EXISTS (
        SELECT 1 FROM vendor_verifikasi x
        WHERE x.vendor_id = 'a19e0020-0000-4000-8000-000000000011'::uuid
    );

    INSERT INTO vendor_user (instansi_id, vendor_id, user_id, vendor_user_peran, vendor_user_utama, created_by)
    SELECT v_instansi, 'a19e0020-0000-4000-8000-000000000011'::uuid, u.user_id, 'pic', true, v_actor
    FROM fw_users u
    WHERE lower(u.username) = 'bambang'
      AND NOT EXISTS (
          SELECT 1 FROM vendor_user x
          WHERE x.vendor_id = 'a19e0020-0000-4000-8000-000000000011'::uuid
            AND x.user_id = u.user_id
      );
    IF FOUND THEN
        v_pair := v_pair + 1;
    END IF;

    RAISE NOTICE '353: vendor diproses ~%; pasangan vendor_user ~%; user perorangan baru=%; password bambang=eproc2026.',
        v_vendor_ins, v_pair, v_user_ins;
END $$;
