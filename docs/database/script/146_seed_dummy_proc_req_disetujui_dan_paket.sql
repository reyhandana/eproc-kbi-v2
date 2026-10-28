-- =============================================================================
-- 146 — Seed dummy: 6 Procurement Request Disetujui + 2 Paket Pengadaan dari ProcReq
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 138 (proc_req*), 143 (paket dari ProcReq), 142 (Dummy PR), 145 (pemetaan metode-tahap)
--
-- ProcReq (pola pemecahan, 1 item pertama tiap "Dummy PR 1..6" dialokasikan penuh, status disetujui):
--   1–4 → metode Tender Terbatas · 5–6 → metode Pengadaan Langsung
--   tahap dari pemetaan metode (5 hari kerja per tahap), 3 persyaratan, tim pengadaan + user, 2 penyedia aktif.
-- Paket:
--   A: ProcReq 1 + 2 digabung (Tender Terbatas) → status draft
--   B: ProcReq 5 (Pengadaan Langsung)           → status published
--   ProcReq 3, 4, 6 dibiarkan Disetujui untuk uji "Bentuk Paket".
-- Idempoten: ProcReq dicek per judul "Dummy ProcReq n –"; paket dibuat hanya bila ProcReq belum di paket aktif.
-- Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/146_seed_dummy_proc_req_disetujui_dan_paket.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_config_tenant uuid := 'a19e0000-0000-4000-8000-000000000001';
BEGIN
    PERFORM set_config('search_path', v_schema, true);

    -- ───────── ProcReq disetujui ─────────
    DECLARE
        n int; v_req record; v_it record; v_metode uuid; v_pr uuid; v_item uuid; v_nomor text;
        v_user text; v_vend uuid[]; v_max int; v_judul text; v_hps numeric; v_t0 timestamptz := date_trunc('day', now()) + interval '7 days';
    BEGIN
        SELECT user_id INTO v_user FROM fw_users WHERE username = 'dummy.staf-tdr';
        SELECT array_agg(vendor_id) INTO v_vend FROM (SELECT vendor_id FROM vendor WHERE instansi_id = v_instansi AND vendor_status = 'active' ORDER BY vendor_id LIMIT 2) s;
        FOR n IN 1..6 LOOP
            SELECT metode_id INTO v_metode FROM md_metode WHERE instansi_id = v_instansi
              AND metode_kode = CASE WHEN n <= 4 THEN 'tender-terbatas' ELSE 'pengadaan-langsung' END;
            SELECT r.request_id, r.organisasi_id, r.unit_id, r.request_judul INTO v_req
              FROM request r WHERE r.tenant_id = v_instansi AND r.request_judul LIKE 'Dummy PR ' || n || ' –%' LIMIT 1;
            CONTINUE WHEN v_req.request_id IS NULL OR v_metode IS NULL;
            SELECT li.* INTO v_it FROM request_lingkup_item li JOIN request_lingkup l USING (request_lingkup_id)
              WHERE l.request_id = v_req.request_id ORDER BY li.request_lingkup_item_urutan, li.request_lingkup_item_id LIMIT 1;
            CONTINUE WHEN v_it.request_lingkup_item_id IS NULL;
            v_judul := 'Dummy ProcReq ' || n || ' – ' || v_it.request_lingkup_item_nama;
            CONTINUE WHEN EXISTS (SELECT 1 FROM proc_req WHERE instansi_id = v_instansi AND proc_req_judul = v_judul);
            CONTINUE WHEN EXISTS (SELECT 1 FROM proc_req_item_source WHERE request_lingkup_item_id = v_it.request_lingkup_item_id);

            SELECT COALESCE(MAX(CAST(substring(proc_req_nomor FROM '[0-9]+$') AS int)), 0) + 1 INTO v_max
              FROM proc_req WHERE instansi_id = v_instansi AND proc_req_nomor LIKE 'PRQ-2026-%';
            v_nomor := 'PRQ-2026-' || lpad(v_max::text, 4, '0');
            v_hps := round(v_it.request_lingkup_item_qty * v_it.request_lingkup_item_harga_satuan, 2);
            v_pr := gen_random_uuid(); v_item := gen_random_uuid();

            INSERT INTO proc_req (proc_req_id, tenant_id, proc_req_nomor, proc_req_judul, proc_req_deskripsi, proc_req_pola, proc_req_status,
                organisasi_id, unit_id, tahun_anggaran, kategori, metode_id, jenis_pengadaan_id, jenis_kontrak, lokasi, sumber_anggaran,
                kode_anggaran, pagu, hps, tkdn, kbli, tgl_mulai, tgl_selesai, created_by, updated_by, approved_by)
            VALUES (v_pr, v_instansi, v_nomor, v_judul, 'Data uji: dibentuk dari ' || v_req.request_judul, 'pemecahan', 'disetujui',
                v_req.organisasi_id, v_req.unit_id, 2026, 'Barang', v_metode,
                (SELECT jenis_pengadaan_id FROM md_jenis_pengadaan WHERE instansi_id = v_instansi ORDER BY jenis_pengadaan_id LIMIT 1),
                'lumsum', 'Kantor Pusat', 'RKAP 2026', 'RKAP-2026-' || lpad(n::text, 3, '0'), v_hps, v_hps, 40, ARRAY['62011'],
                (v_t0)::date, (v_t0 + interval '60 days')::date, v_user, v_user, v_user);

            INSERT INTO proc_req_item (proc_req_item_id, tenant_id, proc_req_id, nama, qty, satuan, harga_satuan, subtotal, urutan, created_by, updated_by)
            VALUES (v_item, v_instansi, v_pr, v_it.request_lingkup_item_nama, v_it.request_lingkup_item_qty, v_it.request_lingkup_item_satuan,
                v_it.request_lingkup_item_harga_satuan, v_hps, 1, v_user, v_user);
            INSERT INTO proc_req_item_source (tenant_id, proc_req_item_id, request_lingkup_item_id, qty_alokasi, nilai_alokasi, created_by)
            VALUES (v_instansi, v_item, v_it.request_lingkup_item_id, v_it.request_lingkup_item_qty, v_hps, v_user);

            -- Tahap dari pemetaan metode, jadwal berurutan 5 hari kerja per tahap.
            INSERT INTO proc_req_tahap (tenant_id, proc_req_id, tahap_id, urutan, mulai, selesai, wajib, created_by)
            SELECT v_instansi, v_pr, mt.tahap_id, mt.metode_tahap_urutan,
                   v_t0 + ((mt.metode_tahap_urutan - 1) * interval '5 days'),
                   v_t0 + (mt.metode_tahap_urutan * interval '5 days') - interval '1 second',
                   mt.metode_tahap_wajib, v_user
              FROM md_metode_tahap mt WHERE mt.tenant_id = v_instansi AND mt.metode_id = v_metode AND mt.metode_tahap_default;

            INSERT INTO proc_req_persyaratan (tenant_id, proc_req_id, nama, wajib, dipilih, urutan, created_by) VALUES
                (v_instansi, v_pr, 'NIB / Izin Usaha', true, true, 1, v_user),
                (v_instansi, v_pr, 'NPWP', true, true, 2, v_user),
                (v_instansi, v_pr, 'Surat Penawaran', true, true, 3, v_user);
            INSERT INTO proc_req_tim (tenant_id, proc_req_id, user_id, peran, created_by) VALUES (v_instansi, v_pr, v_user, 'pengadaan', v_user);
            INSERT INTO proc_req_vendor (tenant_id, proc_req_id, vendor_id, created_by)
              SELECT v_instansi, v_pr, x, v_user FROM unnest(COALESCE(v_vend, ARRAY[]::uuid[])) x;
            INSERT INTO proc_req_status_history (tenant_id, proc_req_id, status_dari, status_ke, user_id, catatan) VALUES
                (v_instansi, v_pr, NULL, 'draft', v_user, 'Data uji'),
                (v_instansi, v_pr, 'draft', 'disetujui', v_user, 'Data uji: disetujui');
        END LOOP;
    END;

    -- ───────── Paket dari ProcReq ─────────
    DECLARE
        spec text[]; ids uuid[]; v_paket uuid; v_status text; v_kode text; v_max int; v_user text; v_first record; v_hps numeric;
        v_eval uuid; v_ok boolean;
    BEGIN
        SELECT user_id INTO v_user FROM fw_users WHERE username = 'dummy.staf-tdr';
        FOREACH spec SLICE 1 IN ARRAY ARRAY[ARRAY['1,2', 'draft'], ARRAY['5', 'published']] LOOP
            SELECT array_agg(proc_req_id ORDER BY proc_req_nomor) INTO ids FROM proc_req
              WHERE instansi_id = v_instansi AND proc_req_status = 'disetujui'
                AND proc_req_judul ~ ('^Dummy ProcReq (' || replace(spec[1], ',', '|') || ') – ');
            CONTINUE WHEN ids IS NULL;
            v_status := spec[2];
            SELECT NOT EXISTS (SELECT 1 FROM paket_proc_req WHERE aktif AND proc_req_id = ANY (ids)) INTO v_ok;
            CONTINUE WHEN NOT v_ok;

            SELECT * INTO v_first FROM proc_req WHERE proc_req_id = ids[1];
            SELECT COALESCE(SUM(hps), 0) INTO v_hps FROM proc_req WHERE proc_req_id = ANY (ids);
            SELECT evaluasi_metode_id INTO v_eval FROM md_metode WHERE metode_id = v_first.metode_id;
            SELECT COALESCE(MAX(CAST(substring(paket_kode FROM '[0-9]+$') AS int)), 0) + 1 INTO v_max
              FROM paket WHERE instansi_id = v_instansi AND paket_kode LIKE 'PKT-2026-%';
            v_kode := 'PKT-2026-' || lpad(v_max::text, 4, '0');
            v_paket := gen_random_uuid();

            INSERT INTO paket (paket_id, tenant_id, paket_kode, metode_id, evaluasi_metode_id, paket_pic_user_id, paket_judul, paket_deskripsi,
                paket_hps, paket_pagu, paket_tkdn, paket_status, organisasi_id, unit_id, tahun_anggaran, jenis_pengadaan_id, kategori,
                jenis_kontrak, lokasi, sumber_anggaran, kode_anggaran, created_by, updated_by)
            VALUES (v_paket, v_instansi, v_kode, v_first.metode_id, v_eval, v_user,
                'Paket – ' || regexp_replace(v_first.proc_req_judul, '^Dummy ProcReq \d+ – ', '') || CASE WHEN array_length(ids, 1) > 1 THEN ' (gabungan)' ELSE '' END,
                'Data uji: dibentuk dari ' || array_length(ids, 1) || ' Procurement Request', v_hps, v_hps, v_first.tkdn, v_status,
                v_first.organisasi_id, v_first.unit_id, 2026, v_first.jenis_pengadaan_id, v_first.kategori, v_first.jenis_kontrak, v_first.lokasi,
                v_first.sumber_anggaran, v_first.kode_anggaran, v_user, v_user);
            INSERT INTO paket_detail (paket_id, tenant_id, paket_tanggal_mulai, paket_tanggal_selesai, paket_tanggal_publish, paket_kbli, created_by, updated_by)
            VALUES (v_paket, v_instansi, v_first.tgl_mulai, v_first.tgl_selesai, CASE WHEN v_status = 'published' THEN now() END, v_first.kbli, v_user, v_user);

            INSERT INTO paket_proc_req (tenant_id, paket_id, proc_req_id, aktif, created_by) SELECT v_instansi, v_paket, x, true, v_user FROM unnest(ids) x;
            UPDATE proc_req SET proc_req_status = 'menjadi_paket', updated_by = v_user, updated_at = now() WHERE proc_req_id = ANY (ids);
            INSERT INTO proc_req_status_history (tenant_id, proc_req_id, status_dari, status_ke, user_id, catatan)
              SELECT v_instansi, x, 'disetujui', 'menjadi_paket', v_user, 'Menjadi paket ' || v_kode FROM unnest(ids) x;

            INSERT INTO paket_item (tenant_id, paket_id, proc_req_item_id, nama, spesifikasi, qty, satuan, harga_satuan, subtotal, urutan, created_by)
              SELECT v_instansi, v_paket, i.proc_req_item_id, i.nama, i.spesifikasi, i.qty, i.satuan, i.harga_satuan, i.subtotal,
                     row_number() OVER (ORDER BY p.proc_req_nomor, i.urutan), v_user
                FROM proc_req_item i JOIN proc_req p USING (proc_req_id) WHERE i.proc_req_id = ANY (ids);
            INSERT INTO paket_tahap (paket_tahap_id, tenant_id, paket_id, tahap_id, paket_tahap_urutan, paket_tahap_status, paket_tahap_mulai,
                paket_tahap_selesai, paket_tahap_keterangan, paket_tahap_wajib, created_by, updated_by)
              SELECT gen_random_uuid(), v_instansi, v_paket, t.tahap_id, t.urutan, 'pending', t.mulai, t.selesai, t.keterangan, t.wajib, v_user, v_user
                FROM proc_req_tahap t WHERE t.proc_req_id = ids[1];
            INSERT INTO paket_persyaratan (tenant_id, paket_id, nama, wajib, dipilih, keterangan, urutan, created_by)
              SELECT v_instansi, v_paket, s.nama, bool_or(s.wajib), bool_or(s.dipilih), NULL, row_number() OVER (ORDER BY min(s.urutan)), v_user
                FROM proc_req_persyaratan s WHERE s.proc_req_id = ANY (ids) GROUP BY s.nama;
            INSERT INTO paket_tim (tenant_id, paket_id, user_id, peran, created_by)
              SELECT DISTINCT v_instansi, v_paket, user_id, peran, v_user FROM proc_req_tim WHERE proc_req_id = ANY (ids);
            INSERT INTO paket_vendor (tenant_id, paket_id, vendor_id, created_by)
              SELECT DISTINCT v_instansi, v_paket, vendor_id, v_user FROM proc_req_vendor WHERE proc_req_id = ANY (ids);
            INSERT INTO paket_status_history (tenant_id, paket_id, status_dari, status_ke, user_id, catatan) VALUES
                (v_instansi, v_paket, NULL, 'draft', v_user, 'Dibentuk dari ' || array_length(ids, 1) || ' Procurement Request (data uji)');
            IF v_status = 'published' THEN
                INSERT INTO paket_status_history (tenant_id, paket_id, status_dari, status_ke, user_id, catatan) VALUES (v_instansi, v_paket, 'draft', 'published', v_user, 'Data uji');
            END IF;
        END LOOP;
    END;

    RAISE NOTICE '146: seed ProcReq disetujui + paket dari ProcReq selesai (schema %).', v_schema;
END $$;
