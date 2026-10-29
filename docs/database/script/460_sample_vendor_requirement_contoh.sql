-- =============================================================================
-- 460 — Contoh data kelengkapan berversi (instansi kode 1)
--
-- Schema: DB_PG_SCHEMA (eproc). Idempoten lewat nomor dokumen CONTOH-460.
--   PT Maju Bersama (aktif): versi lama disetujui, laporan keuangan v2 menunggu.
--   PT Integra (menunggu): campuran menunggu, revisi, dan tolak.
--   PT Jaya Merdeka (draf): belum diajukan.
--   ./script/run-pg-sql.sh docs/database/script/460_sample_vendor_requirement_contoh.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_instansi uuid;
    v_actor text;
    r record;
    v_vendor uuid;
    v_type uuid;
    v_req uuid;
    v_doc uuid;
    v_approved uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    EXECUTE format('SET search_path TO %I', v_schema);

    SELECT instansi_id INTO v_instansi FROM instansi WHERE instansi_kode = '1' LIMIT 1;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Instansi kode 1 tidak ditemukan.';
    END IF;

    SELECT u.user_id INTO v_actor
    FROM fw_group_has_users g
    JOIN fw_users u ON u.user_id = g.user_id
    WHERE g.group_id = 'tim-pengadaan'
    ORDER BY u.user_id
    LIMIT 1;
    IF v_actor IS NULL THEN
        SELECT user_id INTO v_actor FROM fw_users ORDER BY user_id LIMIT 1;
    END IF;

    CREATE TEMP TABLE contoh_dok (
        vendor_kode text,
        type_kode text,
        kategori text,
        jenis text,
        nomor text,
        versi int,
        status text,
        sumber text,
        berlaku date,
        catatan text
    ) ON COMMIT DROP;

    INSERT INTO contoh_dok VALUES
        ('VND-0201', 'NIB', 'nib', 'NIB', 'CONTOH-460-NIB-0201', 1, 'approved', 'pengadaan', DATE '2027-12-31', NULL),
        ('VND-0201', 'AKTA_PENDIRIAN', 'akta', 'Akta Pendirian', 'CONTOH-460-AKTA-0201', 1, 'approved', 'pengadaan', NULL, NULL),
        ('VND-0201', 'IZIN', 'izin', 'SIUP', 'CONTOH-460-SIUP-0201', 1, 'approved', 'profile', DATE '2026-12-31', NULL),
        ('VND-0201', 'LAP_PAJAK', 'pajak', 'SPT Tahunan', 'CONTOH-460-SPT-0201', 1, 'approved', 'profile', NULL, NULL),
        ('VND-0201', 'LAP_KEUANGAN', 'keuangan', 'Laporan Keuangan', 'CONTOH-460-LK-0201-2024', 1, 'approved', 'profile', NULL, NULL),
        ('VND-0201', 'LAP_KEUANGAN', 'keuangan', 'Laporan Keuangan', 'CONTOH-460-LK-0201-2025', 2, 'pending_review', 'profile', NULL, NULL),
        ('VND-0201', 'AKTA_PERUBAHAN', 'akta', 'Akta Perubahan', 'CONTOH-460-AKTA-UBAH-0201', 1, 'draft', 'profile', NULL, NULL),
        ('VND-0003', 'AKTA_PENDIRIAN', 'akta', 'Akta Pendirian', 'CONTOH-460-AKTA-0003', 1, 'pending_review', 'profile', NULL, NULL),
        ('VND-0003', 'IZIN', 'izin', 'SIUP', 'CONTOH-460-SIUP-0003', 1, 'revision_required', 'profile', DATE '2025-06-30', 'Nomor izin tidak terbaca. Unggah ulang halaman yang jelas.'),
        ('VND-0003', 'LAP_PAJAK', 'pajak', 'SPT Tahunan', 'CONTOH-460-SPT-0003', 1, 'pending_review', 'profile', NULL, NULL),
        ('VND-0003', 'LAP_KEUANGAN', 'keuangan', 'Laporan Keuangan', 'CONTOH-460-LK-0003', 1, 'rejected', 'profile', NULL, 'Laporan bukan tahun berjalan.'),
        ('VND-0004', 'NIB', 'nib', 'NIB', 'CONTOH-460-NIB-0004', 1, 'draft', 'profile', NULL, NULL),
        ('VND-0004', 'AKTA_PENDIRIAN', 'akta', 'Akta Pendirian', 'CONTOH-460-AKTA-0004', 1, 'draft', 'profile', NULL, NULL);

    FOR r IN SELECT * FROM contoh_dok LOOP
        SELECT vendor_id INTO v_vendor
        FROM vendor
        WHERE instansi_id = v_instansi AND vendor_kode = r.vendor_kode;
        IF v_vendor IS NULL THEN
            RAISE NOTICE '460: % tidak ada, lewati %.', r.vendor_kode, r.nomor;
            CONTINUE;
        END IF;

        SELECT vendor_requirement_type_id INTO v_type
        FROM vendor_requirement_type
        WHERE instansi_id = v_instansi AND kode = r.type_kode;
        IF v_type IS NULL THEN
            RAISE NOTICE '460: jenis % tidak ada.', r.type_kode;
            CONTINUE;
        END IF;

        SELECT vendor_dokumen_id INTO v_doc
        FROM vendor_dokumen
        WHERE vendor_id = v_vendor AND vendor_dokumen_nomor = r.nomor AND versi = r.versi;
        IF v_doc IS NOT NULL THEN
            CONTINUE;
        END IF;

        SELECT vendor_requirement_id INTO v_req
        FROM vendor_requirement
        WHERE vendor_id = v_vendor
          AND vendor_requirement_type_id = v_type
          AND instance_key IS NULL;
        IF v_req IS NULL THEN
            v_req := gen_random_uuid();
            INSERT INTO vendor_requirement (
                vendor_requirement_id, instansi_id, vendor_id, vendor_requirement_type_id,
                created_by, updated_by
            ) VALUES (
                v_req, v_instansi, v_vendor, v_type, v_actor, v_actor
            );
        END IF;

        v_doc := gen_random_uuid();
        INSERT INTO vendor_dokumen (
            vendor_dokumen_id, instansi_id, vendor_id, vendor_dokumen_jenis, vendor_dokumen_kategori,
            vendor_dokumen_nomor, vendor_dokumen_pemberi, vendor_dokumen_berlaku_sampai,
            vendor_dokumen_keterangan, vendor_requirement_id, requirement_type_id,
            versi, review_status, sumber, created_by, updated_by
        ) VALUES (
            v_doc, v_instansi, v_vendor, r.jenis, r.kategori,
            r.nomor, 'Contoh data', r.berlaku,
            'CONTOH-460', v_req, v_type,
            r.versi, r.status, r.sumber, v_actor, v_actor
        );

        IF r.catatan IS NOT NULL THEN
            INSERT INTO vendor_dokumen_review (
                instansi_id, vendor_dokumen_id, keputusan, catatan, reviewer_user_id
            ) VALUES (
                v_instansi, v_doc,
                CASE r.status WHEN 'revision_required' THEN 'revision' ELSE 'reject' END,
                r.catatan, v_actor
            );
        END IF;
    END LOOP;

    -- Arahkan versi terkini dan versi disetujui pada contoh ini.
    FOR v_req IN
        SELECT DISTINCT d.vendor_requirement_id
        FROM vendor_dokumen d
        WHERE d.vendor_dokumen_keterangan = 'CONTOH-460'
          AND d.vendor_requirement_id IS NOT NULL
    LOOP
        SELECT vendor_dokumen_id INTO v_doc
        FROM vendor_dokumen
        WHERE vendor_requirement_id = v_req
        ORDER BY versi DESC
        LIMIT 1;
        SELECT vendor_dokumen_id INTO v_approved
        FROM vendor_dokumen
        WHERE vendor_requirement_id = v_req AND review_status = 'approved'
        ORDER BY versi DESC
        LIMIT 1;
        UPDATE vendor_requirement
        SET latest_version_id = v_doc,
            approved_version_id = COALESCE(v_approved, approved_version_id),
            updated_by = v_actor,
            updated_at = now()
        WHERE vendor_requirement_id = v_req;
    END LOOP;

    RAISE NOTICE '460: contoh kelengkapan siap untuk instansi %.', v_instansi;
END $$;
