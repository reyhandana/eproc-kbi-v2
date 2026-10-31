-- =============================================================================
-- 467 — Satu Purchase Request disetujui (pengusul: user tono) → Request Masuk
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Status request = disetujui, belum ditinjau pengadaan (request_reviewed_at kosong)
-- sehingga tampil di modul request-inbox sebagai menunggu tinjauan.
-- Idempoten: hapus baris prefiks UUID a4670000-0000-4000-8000-* lalu insert ulang.
--
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/467_seed_pr_disetujui_tono_request_masuk.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tahun int := EXTRACT(YEAR FROM CURRENT_DATE)::int;

    v_tono text;
    v_tono_nama text;
    v_tono_uj uuid;
    v_jabatan_id uuid;
    v_jabatan_nama text;
    v_instansi uuid;
    v_org uuid;
    v_org_nama text;

    v_jenis uuid;
    v_metode uuid;

    v_request_id uuid := 'a4670000-0000-4000-8000-000000000010';
    v_lingkup_id uuid := 'a4670000-0000-4000-8000-000000000020';
    v_item_id uuid := 'a4670000-0000-4000-8000-000000000030';
    v_nomor text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.request tidak ditemukan.', v_schema;
    END IF;

    SELECT u.user_id, u.nama INTO v_tono, v_tono_nama
      FROM fw_users u
     WHERE lower(u.username) = 'tono' AND COALESCE(u.active, 1) <> 0
     LIMIT 1;
    IF v_tono IS NULL THEN
        RAISE EXCEPTION 'User tono tidak ditemukan / tidak aktif.';
    END IF;

    SELECT uj.user_jabatan_id, uj.organisasi_id, uj.organisasi_nama,
           uj.jabatan_id, uj.jabatan_nama, uj.instansi_id
      INTO v_tono_uj, v_org, v_org_nama, v_jabatan_id, v_jabatan_nama, v_instansi
      FROM user_jabatan uj
     WHERE uj.user_id = v_tono AND uj.active = 1 AND uj.is_primary = 1
     LIMIT 1;
    IF v_tono_uj IS NULL OR v_org IS NULL OR v_instansi IS NULL THEN
        RAISE EXCEPTION 'Penempatan jabatan primary tono tidak lengkap (organisasi/instansi).';
    END IF;

    v_tono_nama := COALESCE(NULLIF(trim(v_tono_nama), ''), 'Tono Wibowo');
    IF v_org_nama IS NULL OR trim(v_org_nama) = '' THEN
        SELECT organisasi_nama INTO v_org_nama FROM organisasi WHERE organisasi_id = v_org;
    END IF;
    IF v_jabatan_nama IS NULL AND v_jabatan_id IS NOT NULL THEN
        SELECT jabatan_nama INTO v_jabatan_nama FROM jabatan WHERE jabatan_id = v_jabatan_id;
    END IF;
    v_org_nama := COALESCE(NULLIF(trim(v_org_nama), ''), 'Unit Pengembangan Backend dan Integrasi');
    v_jabatan_nama := COALESCE(NULLIF(trim(v_jabatan_nama), ''), 'Staff Pengembang');

    SELECT jenis_pengadaan_id INTO v_jenis
      FROM md_jenis_pengadaan
     WHERE instansi_id = v_instansi AND jenis_pengadaan_nama = 'Barang'
     LIMIT 1;
    IF v_jenis IS NULL THEN
        SELECT jenis_pengadaan_id INTO v_jenis
          FROM md_jenis_pengadaan WHERE instansi_id = v_instansi ORDER BY jenis_pengadaan_nama LIMIT 1;
    END IF;

    SELECT metode_id INTO v_metode
      FROM md_metode WHERE instansi_id = v_instansi AND metode_kode = 'tender' LIMIT 1;
    IF v_metode IS NULL THEN
        SELECT metode_id INTO v_metode
          FROM md_metode WHERE instansi_id = v_instansi ORDER BY metode_nama LIMIT 1;
    END IF;

    IF v_jenis IS NULL OR v_metode IS NULL THEN
        RAISE EXCEPTION 'Master jenis pengadaan atau metode untuk instansi % belum ada.', v_instansi;
    END IF;

    v_nomor := 'PR-' || v_tahun || '-9010';

    DELETE FROM request_lingkup_item
     WHERE request_lingkup_id IN (
        SELECT request_lingkup_id FROM request_lingkup WHERE request_id = v_request_id
     );
    DELETE FROM request_lingkup WHERE request_id = v_request_id;
    DELETE FROM request_detail WHERE request_id = v_request_id;
    DELETE FROM request
     WHERE request_id = v_request_id
        OR (user_id = v_tono AND request_nomor = v_nomor);

    INSERT INTO request (
        request_id, instansi_id, organisasi_id, organisasi_nama,
        metode_id, jenis_pengadaan_id,
        request_judul, request_deskripsi, request_hps, request_status, request_nomor,
        request_tanggal, request_pic, request_kategori, request_lokasi, request_sumber_anggaran,
        request_pagu, request_saldo_reserved, request_prioritas, request_tanggal_dibutuhkan,
        request_punya_calon_vendor,
        user_id, user_jabatan_id, jabatan_id, jabatan_nama,
        pengusul_organisasi_id, pengusul_organisasi_nama,
        created_by, updated_by, approved_by, created_at, updated_at
    ) VALUES (
        v_request_id, v_instansi, v_org, v_org_nama,
        v_metode, v_jenis,
        'Pengadaan Monitor dan Docking Staf Pengembangan',
        'Pengadaan monitor tambahan dan docking station untuk meja kerja tim pengembangan aplikasi.',
        42000000, 'disetujui',
        v_nomor,
        CURRENT_DATE, v_tono_nama, 'Barang', 'Kantor Pusat', 'OPEX TI ' || v_tahun,
        45000000, false, 'Normal', CURRENT_DATE + 30,
        false,
        v_tono, v_tono_uj, v_jabatan_id, v_jabatan_nama,
        v_org, v_org_nama,
        v_tono, v_tono, v_tono, NOW(), NOW()
    );

    INSERT INTO request_detail (
        request_id, request_target_pelaksanaan, request_jangka_waktu,
        request_jenis_kontrak, request_cara_pembayaran, created_by, updated_by
    ) VALUES (
        v_request_id,
        'Triwulan ' ||
            CASE EXTRACT(QUARTER FROM CURRENT_DATE)::int
                WHEN 1 THEN 'I'
                WHEN 2 THEN 'II'
                WHEN 3 THEN 'III'
                ELSE 'IV'
            END || ' ' || v_tahun,
        '30 hari kalender',
        'harga-satuan',
        'Pembayaran setelah serah terima sesuai berita acara.',
        v_tono, v_tono
    );

    INSERT INTO request_lingkup (
        request_lingkup_id, request_id, request_lingkup_nama, request_lingkup_uraian,
        request_lingkup_urutan, created_by, updated_by
    ) VALUES (
        v_lingkup_id, v_request_id,
        'Perangkat kerja',
        'Monitor dan docking untuk aktivitas pengembangan dan integrasi sistem.',
        1, v_tono, v_tono
    );

    INSERT INTO request_lingkup_item (
        request_lingkup_item_id, request_lingkup_id,
        request_lingkup_item_nama, request_lingkup_item_spesifikasi,
        request_lingkup_item_qty, request_lingkup_item_satuan,
        request_lingkup_item_harga_satuan, request_lingkup_item_subtotal,
        request_lingkup_item_urutan, created_by, updated_by
    ) VALUES (
        v_item_id, v_lingkup_id,
        'Monitor 27 inci dan docking station', 'Resolusi 2K, USB-C, garansi 2 tahun',
        6, 'set', 7000000, 42000000,
        1, v_tono, v_tono
    );

    RAISE NOTICE '467: PR % status disetujui atas nama % — masuk Request Masuk (schema %).',
        v_nomor, v_tono_nama, v_schema;
END $$;
