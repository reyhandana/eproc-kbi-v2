-- =============================================================================
-- 203 — Jabatan Said + contoh PR menunggu approval-nya
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090/096 (struktur + jabatan KABAG-PER), 135 (alur PR), akun username `said`
--
-- Yang dilakukan:
--   1) Tempatkan `said` sebagai Kepala Bagian Perencanaan Pengadaan (KABAG-PER),
--      primary di BAG-PER; penempatan KABAG-PER milik `agung` (jika ada) jadi non-primary.
--   2) Daftarkan ke instansi Kantor Pusat + grup `approver` / `unit-pemohon`.
--   3) Seed 2 Purchase Request status `pending` (nomor PR-2026-9001 / 9002) dari unit
--      BAG-PER, dengan instance approval aktif:
--        - langkah 1: said (status menunggu) — tampil di modul Approval PR
--        - langkah 2: pemegang DIR-PENG / admin (tertunda)
--
-- Idempoten: hapus dulu PR 9001/9002 + approval terkait, lalu insert ulang.
-- Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/203_seed_said_kabag_pending_approval.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_instansi uuid;
    v_said text;
    v_pemohon text;
    v_dir text;
    v_actor text;
    v_inst_kp uuid;
    v_org_bag_per uuid;
    v_jab_kabag uuid;
    v_jenis uuid;
    v_metode uuid;
    v_alur uuid;
    v_lvl1 uuid;
    v_lvl2 uuid;
    v_tahun text := to_char(CURRENT_DATE, 'YYYY');
    r record;
    v_req uuid;
    v_inst uuid;
    v_lingkup uuid;
    n_del int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    SELECT user_id INTO v_said FROM fw_users WHERE username = 'said' LIMIT 1;
    IF v_said IS NULL THEN
        RAISE EXCEPTION 'Akun username said tidak ditemukan.';
    END IF;

    SELECT tenant_id INTO v_instansi FROM organisasi WHERE organisasi_kode = 'BAG-PER' LIMIT 1;
    IF v_instansi IS NULL THEN
        SELECT tenant_id INTO v_instansi FROM organisasi LIMIT 1;
    END IF;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Tenant/organisasi belum ada (jalankan seed struktur 096).';
    END IF;

    SELECT i.instansi_id INTO v_inst_kp
      FROM instansi i
     WHERE i.instansi_kode = 'KP' AND i.tenant_id = v_instansi
     LIMIT 1;
    SELECT o.organisasi_id INTO v_org_bag_per
      FROM organisasi o
     WHERE o.organisasi_kode = 'BAG-PER' AND o.tenant_id = v_instansi
     LIMIT 1;
    SELECT j.jabatan_id INTO v_jab_kabag
      FROM jabatan j
     WHERE j.jabatan_kode = 'KABAG-PER' AND j.instansi_id = v_inst_kp
     LIMIT 1;

    IF v_inst_kp IS NULL OR v_org_bag_per IS NULL OR v_jab_kabag IS NULL THEN
        RAISE EXCEPTION 'Struktur KABAG-PER / BAG-PER / KP belum lengkap (jalankan 096).';
    END IF;

    -- Pemohon contoh: staf BAG-PER (bayu), fallback said (tapi langkah sendiri akan dilewati di alur nyata).
    SELECT user_id INTO v_pemohon FROM fw_users WHERE username = 'bayu' LIMIT 1;
    v_pemohon := COALESCE(v_pemohon, v_said);

    SELECT uj.user_id INTO v_dir
      FROM user_jabatan uj
      JOIN jabatan j ON j.jabatan_id = uj.jabatan_id
     WHERE j.jabatan_kode = 'DIR-PENG' AND uj.active = 1
     ORDER BY uj.is_primary DESC, uj.user_id
     LIMIT 1;
    IF v_dir IS NULL THEN
        SELECT user_id INTO v_dir FROM fw_users WHERE username = 'admin' LIMIT 1;
    END IF;
    v_dir := COALESCE(v_dir, v_said);

    v_actor := v_said;

    SELECT jenis_pengadaan_id INTO v_jenis
      FROM md_jenis_pengadaan WHERE jenis_pengadaan_nama = 'Barang' LIMIT 1;
    IF v_jenis IS NULL THEN
        SELECT jenis_pengadaan_id INTO v_jenis FROM md_jenis_pengadaan ORDER BY jenis_pengadaan_nama LIMIT 1;
    END IF;

    SELECT metode_id INTO v_metode FROM md_metode WHERE metode_nama = 'Tender' LIMIT 1;

    SELECT alur_id INTO v_alur FROM md_alur WHERE alur_nama = 'PR Pusat < Rp 500 jt' LIMIT 1;
    IF v_alur IS NOT NULL THEN
        SELECT alur_level_id INTO v_lvl1 FROM md_alur_level
         WHERE alur_id = v_alur AND alur_level_sort = 1 LIMIT 1;
        SELECT alur_level_id INTO v_lvl2 FROM md_alur_level
         WHERE alur_id = v_alur AND alur_level_sort = 2 LIMIT 1;
    END IF;

    -- ── 1) Jabatan said = Kepala Bagian Perencanaan Pengadaan ──
    UPDATE user_jabatan uj
       SET is_primary = 0, updated_by = v_actor, updated_at = NOW()
      FROM jabatan j
     WHERE uj.jabatan_id = j.jabatan_id
       AND j.jabatan_kode = 'KABAG-PER'
       AND uj.user_id <> v_said
       AND uj.active = 1
       AND uj.is_primary = 1;

    -- Non-primary penempatan lain milik said (satu primary saja).
    UPDATE user_jabatan
       SET is_primary = 0, updated_by = v_actor, updated_at = NOW()
     WHERE user_id = v_said AND active = 1 AND jabatan_id IS DISTINCT FROM v_jab_kabag;

    INSERT INTO user_jabatan (
        user_jabatan_id, tenant_id, user_id, instansi_id, organisasi_id, jabatan_id,
        active, is_primary, jabatan_nama, jabatan_kode, organisasi_nama, organisasi_kode,
        created_by, updated_by
    )
    SELECT gen_random_uuid(), v_instansi, v_said, v_inst_kp, v_org_bag_per, v_jab_kabag,
           1, 1,
           'Kepala Bagian Perencanaan Pengadaan', 'KABAG-PER',
           'Bagian Perencanaan Pengadaan', 'BAG-PER',
           v_actor, v_actor
     WHERE NOT EXISTS (
         SELECT 1 FROM user_jabatan uj
          WHERE uj.user_id = v_said AND uj.jabatan_id = v_jab_kabag AND uj.active = 1
     );

    UPDATE user_jabatan
       SET is_primary = 1,
           jabatan_nama = 'Kepala Bagian Perencanaan Pengadaan',
           jabatan_kode = 'KABAG-PER',
           organisasi_nama = 'Bagian Perencanaan Pengadaan',
           organisasi_kode = 'BAG-PER',
           organisasi_id = v_org_bag_per,
           instansi_id = v_inst_kp,
           updated_by = v_actor,
           updated_at = NOW()
     WHERE user_id = v_said AND jabatan_id = v_jab_kabag AND active = 1;

    INSERT INTO user_instansi (user_id, instansi_id, tenant_id)
    VALUES (v_said, v_inst_kp, v_instansi)
    ON CONFLICT (user_id, instansi_id) DO NOTHING;

    INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
    SELECT g.gid, v_said, NOW(), NOW()
      FROM (VALUES ('approver'), ('unit-pemohon')) AS g(gid)
     WHERE EXISTS (SELECT 1 FROM fw_groups WHERE group_id = g.gid)
       AND NOT EXISTS (
           SELECT 1 FROM fw_group_has_users x
            WHERE x.group_id = g.gid AND x.user_id = v_said
       );

    -- ── 2) Bersihkan seed lama 9001/9002 ──
    FOR r IN
        SELECT request_id FROM request
         WHERE request_nomor IN (
             'PR-' || v_tahun || '-9001',
             'PR-' || v_tahun || '-9002'
         )
    LOOP
        IF to_regclass(format('%I.approval_tautan_publik', v_schema)) IS NOT NULL THEN
            DELETE FROM approval_tautan_publik tp
             WHERE tp.approval_tugas_id IN (
                SELECT t.approval_tugas_id
                  FROM approval_tugas t
                  JOIN approval_instance i ON i.approval_instance_id = t.approval_instance_id
                 WHERE i.approval_instance_tipe_dokumen = 'request'
                   AND i.approval_instance_dokumen_id = r.request_id
             );
        END IF;
        DELETE FROM approval_tugas t
         USING approval_instance i
         WHERE t.approval_instance_id = i.approval_instance_id
           AND i.approval_instance_tipe_dokumen = 'request'
           AND i.approval_instance_dokumen_id = r.request_id;
        DELETE FROM approval_instance
         WHERE approval_instance_tipe_dokumen = 'request'
           AND approval_instance_dokumen_id = r.request_id;
        DELETE FROM request_vendor WHERE request_id = r.request_id;
        DELETE FROM request_tim WHERE request_id = r.request_id;
        DELETE FROM request_dokumen WHERE request_id = r.request_id;
        DELETE FROM request_detail WHERE request_id = r.request_id;
        DELETE FROM request_lingkup_item
         WHERE request_lingkup_id IN (SELECT request_lingkup_id FROM request_lingkup WHERE request_id = r.request_id);
        DELETE FROM request_lingkup WHERE request_id = r.request_id;
        DELETE FROM request WHERE request_id = r.request_id;
        GET DIAGNOSTICS n_del = ROW_COUNT;
    END LOOP;

    -- ── 3) Seed 2 PR pending + tugas untuk said ──
    -- PR-9001: pagu kecil (< 500 jt) — alur 2 langkah
    v_req := gen_random_uuid();
    INSERT INTO request (
        request_id, tenant_id, unit_id, organisasi_id, metode_id, jenis_pengadaan_id,
        request_judul, request_deskripsi, request_hps, request_status, request_nomor,
        request_tanggal, request_pic, request_kategori, request_sumber_anggaran,
        request_pagu, request_saldo_reserved, request_prioritas, request_tanggal_dibutuhkan,
        request_punya_calon_vendor, created_by, updated_by
    ) VALUES (
        v_req, v_instansi, 'BAG-PER', v_org_bag_per, v_metode, v_jenis,
        'Pengadaan Perangkat Keras Tim Perencanaan',
        'Menunggu persetujuan Kepala Bagian (Said) — laptop dan monitor untuk staf perencanaan.',
        85000000, 'pending', 'PR-' || v_tahun || '-9001',
        CURRENT_DATE, 'Bayu (Staf Perencanaan)', 'Barang', 'Anggaran Operasional ' || v_tahun,
        90000000, false, 'Mendesak', CURRENT_DATE + 30,
        false, v_pemohon, v_pemohon
    );

    INSERT INTO request_detail (
        request_id, tenant_id, request_target_pelaksanaan, request_jangka_waktu,
        request_jenis_kontrak, request_cara_pembayaran, created_by, updated_by
    ) VALUES (
        v_req, v_instansi, 'Triwulan berjalan', '45 hari kalender',
        'harga-satuan', 'Pembayaran setelah serah terima.', v_pemohon, v_pemohon
    );

    v_lingkup := gen_random_uuid();
    INSERT INTO request_lingkup (
        request_lingkup_id, tenant_id, request_id, request_lingkup_nama,
        request_lingkup_uraian, request_lingkup_urutan, created_by, updated_by
    ) VALUES (
        v_lingkup, v_instansi, v_req, 'Perangkat kerja',
        'Kebutuhan perangkat untuk uji Approval PR oleh Said.', 1, v_pemohon, v_pemohon
    );

    INSERT INTO request_lingkup_item (
        request_lingkup_item_id, tenant_id, request_lingkup_id,
        request_lingkup_item_nama, request_lingkup_item_qty, request_lingkup_item_satuan,
        request_lingkup_item_harga_satuan, request_lingkup_item_subtotal,
        request_lingkup_item_urutan, created_by, updated_by
    ) VALUES
        (gen_random_uuid(), v_instansi, v_lingkup, 'Laptop bisnis 14 inci', 4, 'unit', 15000000, 60000000, 1, v_pemohon, v_pemohon),
        (gen_random_uuid(), v_instansi, v_lingkup, 'Monitor 24 inci', 4, 'unit', 3500000, 14000000, 2, v_pemohon, v_pemohon);

    UPDATE request SET request_hps = 74000000 WHERE request_id = v_req;

    v_inst := gen_random_uuid();
    INSERT INTO approval_instance (
        approval_instance_id, tenant_id, approval_instance_tipe_dokumen, approval_instance_dokumen_id,
        approval_instance_snapshot, approval_instance_status, approval_instance_alur_id,
        created_by, updated_by
    ) VALUES (
        v_inst, v_instansi, 'request', v_req,
        jsonb_build_object(
            'judul', 'Pengadaan Perangkat Keras Tim Perencanaan',
            'pagu', 90000000,
            '_alur', jsonb_build_object('alur_id', v_alur, 'alur_nama', 'PR Pusat < Rp 500 jt')
        ),
        'menunggu', v_alur, v_pemohon, v_pemohon
    );

    INSERT INTO approval_tugas (
        approval_tugas_id, tenant_id, approval_instance_id,
        approval_tugas_urutan, approval_tugas_user_id, approval_tugas_status,
        approval_tugas_kanal, approval_tugas_alur_level_id, created_by, updated_by
    ) VALUES
        (gen_random_uuid(), v_instansi, v_inst, 1, v_said, 'menunggu', 'in_app', v_lvl1, v_pemohon, v_pemohon),
        (gen_random_uuid(), v_instansi, v_inst, 2, v_dir, 'tertunda', 'in_app', v_lvl2, v_pemohon, v_pemohon);

    -- PR-9002: jasa konsultansi kecil — juga menunggu said
    v_req := gen_random_uuid();
    INSERT INTO request (
        request_id, tenant_id, unit_id, organisasi_id, metode_id, jenis_pengadaan_id,
        request_judul, request_deskripsi, request_hps, request_status, request_nomor,
        request_tanggal, request_pic, request_kategori, request_sumber_anggaran,
        request_pagu, request_saldo_reserved, request_prioritas, request_tanggal_dibutuhkan,
        request_punya_calon_vendor, created_by, updated_by
    ) VALUES (
        v_req, v_instansi, 'BAG-PER', v_org_bag_per, v_metode, v_jenis,
        'Jasa Pendampingan Penyusunan Rencana Pengadaan',
        'Menunggu persetujuan Kepala Bagian (Said) — pendampingan penyusunan rencana tahunan.',
        120000000, 'pending', 'PR-' || v_tahun || '-9002',
        CURRENT_DATE, 'Bayu (Staf Perencanaan)', 'Jasa Konsultansi', 'Anggaran Perencanaan ' || v_tahun,
        125000000, false, 'Normal', CURRENT_DATE + 45,
        false, v_pemohon, v_pemohon
    );

    INSERT INTO request_detail (
        request_id, tenant_id, request_target_pelaksanaan, request_jangka_waktu,
        request_jenis_kontrak, request_cara_pembayaran, created_by, updated_by
    ) VALUES (
        v_req, v_instansi, 'Semester berjalan', '60 hari kalender',
        'lumpsum', 'Termin sesuai progres.', v_pemohon, v_pemohon
    );

    v_lingkup := gen_random_uuid();
    INSERT INTO request_lingkup (
        request_lingkup_id, tenant_id, request_id, request_lingkup_nama,
        request_lingkup_uraian, request_lingkup_urutan, created_by, updated_by
    ) VALUES (
        v_lingkup, v_instansi, v_req, 'Pendampingan perencanaan',
        'Paket jasa untuk uji daftar Approval PR.', 1, v_pemohon, v_pemohon
    );

    INSERT INTO request_lingkup_item (
        request_lingkup_item_id, tenant_id, request_lingkup_id,
        request_lingkup_item_nama, request_lingkup_item_qty, request_lingkup_item_satuan,
        request_lingkup_item_harga_satuan, request_lingkup_item_subtotal,
        request_lingkup_item_urutan, created_by, updated_by
    ) VALUES
        (gen_random_uuid(), v_instansi, v_lingkup, 'Workshop dan penyusunan dokumen', 1, 'paket', 120000000, 120000000, 1, v_pemohon, v_pemohon);

    v_inst := gen_random_uuid();
    INSERT INTO approval_instance (
        approval_instance_id, tenant_id, approval_instance_tipe_dokumen, approval_instance_dokumen_id,
        approval_instance_snapshot, approval_instance_status, approval_instance_alur_id,
        created_by, updated_by
    ) VALUES (
        v_inst, v_instansi, 'request', v_req,
        jsonb_build_object(
            'judul', 'Jasa Pendampingan Penyusunan Rencana Pengadaan',
            'pagu', 125000000,
            '_alur', jsonb_build_object('alur_id', v_alur, 'alur_nama', 'PR Pusat < Rp 500 jt')
        ),
        'menunggu', v_alur, v_pemohon, v_pemohon
    );

    INSERT INTO approval_tugas (
        approval_tugas_id, tenant_id, approval_instance_id,
        approval_tugas_urutan, approval_tugas_user_id, approval_tugas_status,
        approval_tugas_kanal, approval_tugas_alur_level_id, created_by, updated_by
    ) VALUES
        (gen_random_uuid(), v_instansi, v_inst, 1, v_said, 'menunggu', 'in_app', v_lvl1, v_pemohon, v_pemohon),
        (gen_random_uuid(), v_instansi, v_inst, 2, v_dir, 'tertunda', 'in_app', v_lvl2, v_pemohon, v_pemohon);

    RAISE NOTICE '203: said = KABAG-PER; seed PR-%-9001 & PR-%-9002 menunggu approval said (schema %).',
                 v_tahun, v_tahun, v_schema;
END $$;
