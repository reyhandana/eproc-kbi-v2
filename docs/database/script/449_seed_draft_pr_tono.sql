-- =============================================================================
-- 449 — Satu Purchase Request draft (pengusul: user tono, penempatan primary)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Idempoten: hapus baris prefiks UUID a4490000-0000-4000-8000-* (+ anak CASCADE).
-- Satu PR draft; teks bisnis tanpa label seed/tono di judul atau uraian.
--
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/449_seed_draft_pr_tono.sql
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
    v_metode_tender uuid;

    v_request_id uuid := 'a4490000-0000-4000-8000-000000000010';
    v_lingkup_id uuid := 'a4490000-0000-4000-8000-000000000020';
    v_item_id uuid := 'a4490000-0000-4000-8000-000000000030';

    n_del int := 0;
    r record;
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

    SELECT metode_id INTO v_metode_tender
      FROM md_metode WHERE instansi_id = v_instansi AND metode_kode = 'tender' LIMIT 1;

    IF v_jenis IS NULL THEN
        RAISE EXCEPTION 'Master jenis pengadaan untuk instansi % belum ada.', v_instansi;
    END IF;

    -- Hapus approval/workflow sebelum DELETE request (hindari timeline yatim bila request_id/nomor dipakai ulang).
    FOR r IN
        SELECT request_id FROM request
         WHERE request_id::text LIKE 'a4490000-0000-4000-8000-%'
            OR (user_id = v_tono AND request_nomor LIKE 'PR-' || v_tahun || '-S449-%')
            OR (user_id = v_tono AND request_nomor = 'PR-' || v_tahun || '-9001')
    LOOP
        CREATE TEMP TABLE _449_wf ON COMMIT DROP AS
        SELECT i.id FROM workflow_instances i WHERE i.entity_id = r.request_id::text;
        IF EXISTS (SELECT 1 FROM _449_wf) THEN
            DELETE FROM workflow_decisions d
             USING workflow_tasks t, _449_wf w
             WHERE d.task_id = t.id AND t.instance_id = w.id;
            DELETE FROM workflow_tasks t USING _449_wf w WHERE t.instance_id = w.id;
            DELETE FROM workflow_execution_tokens x USING _449_wf w WHERE x.instance_id = w.id;
            DELETE FROM workflow_instance_edges e USING _449_wf w WHERE e.instance_id = w.id;
            DELETE FROM workflow_instance_nodes n USING _449_wf w WHERE n.instance_id = w.id;
            DELETE FROM workflow_route_decisions rd USING _449_wf w WHERE rd.instance_id = w.id;
            IF to_regclass(format('%I.workflow_adhoc_requests', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_adhoc_requests a USING _449_wf w WHERE a.instance_id = w.id;
            END IF;
            DELETE FROM workflow_inbox_receipts ir
             WHERE ir.event_id IN (
                SELECT o.id FROM workflow_outbox_events o JOIN _449_wf w ON o.aggregate_id = w.id
             );
            DELETE FROM workflow_outbox_events o USING _449_wf w WHERE o.aggregate_id = w.id;
            DELETE FROM workflow_audit_logs al USING _449_wf w WHERE al.instance_id = w.id;
            DELETE FROM workflow_instances i USING _449_wf w WHERE i.id = w.id;
        END IF;
        DROP TABLE IF EXISTS _449_wf;

        IF to_regclass(format('%I.approval_tautan_publik', v_schema)) IS NOT NULL THEN
            DELETE FROM approval_tautan_publik tp
             WHERE tp.approval_tugas_id IN (
                SELECT t.approval_tugas_id
                  FROM approval_tugas t
                  JOIN approval_instance i ON i.approval_instance_id = t.approval_instance_id
                 WHERE i.approval_instance_tipe_dokumen = 'request'
                   AND i.approval_instance_dokumen_id = r.request_id::text
             );
        END IF;
        DELETE FROM approval_tugas t
         USING approval_instance i
         WHERE t.approval_instance_id = i.approval_instance_id
           AND i.approval_instance_tipe_dokumen = 'request'
           AND i.approval_instance_dokumen_id = r.request_id::text;
        DELETE FROM approval_instance
         WHERE approval_instance_tipe_dokumen = 'request'
           AND approval_instance_dokumen_id = r.request_id::text;
    END LOOP;

    DELETE FROM request
     WHERE request_id::text LIKE 'a4490000-0000-4000-8000-%'
        OR (user_id = v_tono AND request_nomor LIKE 'PR-' || v_tahun || '-S449-%')
        OR (user_id = v_tono AND request_nomor = 'PR-' || v_tahun || '-9001');
    GET DIAGNOSTICS n_del = ROW_COUNT;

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
        v_metode_tender, v_jenis,
        'Pengadaan Laptop Staf Pengembangan',
        'Pengadaan perangkat kerja laptop untuk kebutuhan operasional tim pengembangan aplikasi.',
        70000000, 'draft',
        'PR-' || v_tahun || '-9001',
        CURRENT_DATE, v_tono_nama, 'Barang', 'Kantor Pusat', 'OPEX TI ' || v_tahun,
        75000000, false, 'Normal', CURRENT_DATE + 45,
        false,
        v_tono, v_tono_uj, v_jabatan_id, v_jabatan_nama,
        v_org, v_org_nama,
        v_tono, v_tono, NULL, NOW(), NOW()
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
        '60 hari kalender',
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
        'Kebutuhan laptop standar untuk aktivitas pengembangan dan integrasi sistem.',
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
        'Laptop bisnis 14 inci', 'RAM 16GB, SSD 512GB, garansi 3 tahun',
        5, 'unit', 14000000, 70000000,
        1, v_tono, v_tono
    );

    RAISE NOTICE '449: hapus % baris PR lama; insert 1 PR draft (schema %, nomor PR-%-9001).',
        n_del, v_schema, v_tahun;
END $$;
