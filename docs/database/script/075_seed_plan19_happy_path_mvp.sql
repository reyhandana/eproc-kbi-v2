-- =============================================================================
-- 075 — Seed Plan 19: prasyarat + happy-path MVP (satu tenant)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default eproc)
--
-- Isi:
--   1) tenant_config flags MVP
--   2) profil evaluasi lowest_price + metode + jenis + metode_tahap
--   3) 2 vendor active (drt_simple approved)
--   4) usulan disetujui → paket selesai → 1 ronde harga → evaluasi →
--      penetapan → kontrak pola B → PO/SPK + Agreement + BAST approved
--   5) audit_log contoh
--
-- Juga: isi fw_users.meta.tenant_id bila masih kosong (agar login bisa
-- melihat data). Tidak membuat user/password baru, tidak menimpa tenant_id
-- yang sudah terisi.
--
-- Idempoten. Bukan pengganti walkthrough UI (submit vendor tetap perlu akun).
-- Prasyarat: 030, 032, 034, 040, 042, 047, 049, 051, 053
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
    v_formula uuid;
    v_tipe_harga uuid;
    v_eval uuid := 'a19e0001-0000-4000-8000-000000000001';
    v_komp uuid := 'a19e0001-0000-4000-8000-000000000002';
    v_metode uuid := 'a19e0002-0000-4000-8000-000000000001';
    v_jenis uuid := 'a19e0003-0000-4000-8000-000000000001';
    v_vendor_a uuid := 'a19e0010-0000-4000-8000-000000000001';
    v_vendor_b uuid := 'a19e0010-0000-4000-8000-000000000002';
    v_usulan uuid := 'a19e0020-0000-4000-8000-000000000001';
    v_paket uuid := 'a19e0030-0000-4000-8000-000000000001';
    v_tahap_bid uuid;
    v_ronde uuid := 'a19e0040-0000-4000-8000-000000000001';
    v_sub_a uuid := 'a19e0041-0000-4000-8000-000000000001';
    v_sub_b uuid := 'a19e0041-0000-4000-8000-000000000002';
    v_penetapan uuid := 'a19e0060-0000-4000-8000-000000000001';
    v_kontrak uuid := 'a19e0070-0000-4000-8000-000000000001';
    v_flags jsonb := jsonb_build_object(
        'plan_type', 'none',
        'request_form', 'standalone_form',
        'verification_model', 'drt_simple',
        'contract_closure_pattern', 'po_spk_agreement_bast',
        'require_ba_approval', false,
        'prinsip_enabled', false,
        'anggaran_enabled', false,
        'inventory_enabled', false,
        'customer_enabled', false,
        'tte_enabled', false,
        'blast_vendor_enabled', false
    );
    v_kode text;
    v_urut int;
    v_tahap uuid;
    v_pt uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.paket', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket tidak ditemukan. Terapkan skrip 030–053 dulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;
    IF v_actor IS NULL OR v_actor = '' THEN
        RAISE EXCEPTION 'Tidak ada baris fw_users — buat user login dulu.';
    END IF;

    -- Pakai tenant_id yang sudah ada di meta user; fallback instansi GTN (a19e0300-0000-4000-8000-000000000001)
    EXECUTE format(
        $sql$
        SELECT COALESCE(
            (
                SELECT NULLIF(trim(u.meta::jsonb->>'tenant_id'), '')::uuid
                FROM %I.fw_users u
                WHERE u.meta IS NOT NULL
                  AND NULLIF(trim(u.meta::jsonb->>'tenant_id'), '') IS NOT NULL
                ORDER BY CASE WHEN COALESCE(u.isadmin, 0) <> 0 THEN 0 ELSE 1 END, u.user_id
                LIMIT 1
            ),
            'a19e0000-0000-4000-8000-000000000001'::uuid
        )
        $sql$,
        v_schema
    ) INTO v_config_tenant;

    -- Isi tenant_id hanya bila masih kosong (jangan menimpa tenant lain)
    EXECUTE format(
        $sql$
        UPDATE %I.fw_users
        SET meta = CASE
            WHEN meta IS NULL THEN json_build_object('tenant_id', %L)
            WHEN COALESCE(trim(meta::jsonb->>'tenant_id'), '') = ''
                THEN (COALESCE(meta::jsonb, '{}'::jsonb) || jsonb_build_object('tenant_id', %L))::json
            ELSE meta
        END
        $sql$,
        v_schema, v_config_tenant::text, v_config_tenant::text
    );

    EXECUTE format(
        $sql$ SELECT evaluasi_formula_id FROM %I.md_evaluasi_formula WHERE evaluasi_formula_kode = 'lowest_price' $sql$,
        v_schema
    ) INTO v_formula;
    IF v_formula IS NULL THEN
        RAISE EXCEPTION 'Seed 030 evaluasi_formula lowest_price tidak ditemukan.';
    END IF;

    EXECUTE format(
        $sql$ SELECT bidding_tipe_ronde_id FROM %I.md_bidding_tipe_ronde WHERE bidding_tipe_ronde_kode = 'harga' $sql$,
        v_schema
    ) INTO v_tipe_harga;
    IF v_tipe_harga IS NULL THEN
        RAISE EXCEPTION 'Seed 030 bidding_tipe_ronde harga tidak ditemukan.';
    END IF;

    -- ── tenant_config ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.tenant_config (
            tenant_config_id, instansi_id, tenant_config_json, created_by, updated_by, created_at, updated_at
        )
        VALUES (
            'a19e0000-0000-4000-8000-000000000010', %L::uuid, %L::jsonb, %L, %L, NOW(), NOW()
        )
        ON CONFLICT (instansi_id) DO UPDATE
        SET tenant_config_json = EXCLUDED.tenant_config_json,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        $sql$,
        v_schema, v_instansi, v_flags, v_actor, v_actor
    );

    -- ── profil evaluasi ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.md_evaluasi_metode (
            evaluasi_metode_id, instansi_id, evaluasi_formula_id, evaluasi_metode_nama,
            evaluasi_metode_status, created_by, updated_by, created_at, updated_at
        )
        VALUES (%L, %L, %L, 'Harga Terendah MVP', 'aktif', %L, %L, NOW(), NOW())
        ON CONFLICT (instansi_id, evaluasi_metode_nama) DO UPDATE
        SET evaluasi_formula_id = EXCLUDED.evaluasi_formula_id,
            evaluasi_metode_status = 'aktif',
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        $sql$,
        v_schema, v_eval, v_instansi, v_formula, v_actor, v_actor
    );
    EXECUTE format(
        $sql$ SELECT evaluasi_metode_id FROM %I.md_evaluasi_metode WHERE instansi_id = %L AND evaluasi_metode_nama = 'Harga Terendah MVP' $sql$,
        v_schema, v_instansi
    ) INTO v_eval;

    EXECUTE format(
        $sql$
        INSERT INTO %I.md_evaluasi_metode_komponen (
            evaluasi_metode_komponen_id, instansi_id, evaluasi_metode_id,
            evaluasi_metode_komponen_nama, evaluasi_metode_komponen_tipe,
            evaluasi_metode_komponen_sumber, evaluasi_metode_komponen_bobot,
            evaluasi_metode_komponen_urutan, created_by, updated_by, created_at, updated_at
        )
        VALUES (%L, %L, %L, 'Harga penawaran', 'skor', 'harga_otomatis', 100, 1, %L, %L, NOW(), NOW())
        ON CONFLICT (evaluasi_metode_id, evaluasi_metode_komponen_urutan) DO NOTHING
        $sql$,
        v_schema, v_komp, v_instansi, v_eval, v_actor, v_actor
    );
    EXECUTE format(
        $sql$
        SELECT evaluasi_metode_komponen_id FROM %I.md_evaluasi_metode_komponen
        WHERE evaluasi_metode_id = %L AND evaluasi_metode_komponen_urutan = 1
        $sql$,
        v_schema, v_eval
    ) INTO v_komp;

    -- ── metode + jenis ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.md_metode (
            metode_id, instansi_id, metode_kode, metode_nama, metode_deskripsi,
            metode_urutan, evaluasi_metode_id, created_by, updated_by, created_at, updated_at
        )
        VALUES (%L, %L, 'mvp-ebidding', 'e-Bidding MVP', 'Metode happy-path Plan 19', 1, %L, %L, %L, NOW(), NOW())
        ON CONFLICT (instansi_id, metode_kode) DO UPDATE
        SET evaluasi_metode_id = EXCLUDED.evaluasi_metode_id,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        $sql$,
        v_schema, v_metode, v_instansi, v_eval, v_actor, v_actor
    );
    EXECUTE format(
        $sql$ SELECT metode_id FROM %I.md_metode WHERE instansi_id = %L AND metode_kode = 'mvp-ebidding' $sql$,
        v_schema, v_instansi
    ) INTO v_metode;

    EXECUTE format(
        $sql$
        INSERT INTO %I.md_jenis_pengadaan (
            jenis_pengadaan_id, instansi_id, jenis_pengadaan_nama, evaluasi_metode_id,
            created_by, updated_by, created_at, updated_at
        )
        VALUES (%L, %L, 'Barang MVP', %L, %L, %L, NOW(), NOW())
        ON CONFLICT (instansi_id, jenis_pengadaan_nama) DO UPDATE
        SET evaluasi_metode_id = EXCLUDED.evaluasi_metode_id,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        $sql$,
        v_schema, v_jenis, v_instansi, v_eval, v_actor, v_actor
    );

    v_urut := 0;
    FOREACH v_kode IN ARRAY ARRAY[
        'aanwijzing', 'e_bidding', 'evaluasi', 'penetapan_pemenang',
        'po_spk', 'agreement', 'bast'
    ]
    LOOP
        v_urut := v_urut + 1;
        EXECUTE format(
            $sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = %L $sql$,
            v_schema, v_kode
        ) INTO v_tahap;
        IF v_tahap IS NULL THEN
            RAISE EXCEPTION 'Tahap % tidak ada (seed 030).', v_kode;
        END IF;
        EXECUTE format(
            $sql$
            INSERT INTO %I.md_metode_tahap (instansi_id, metode_id, tahap_id, metode_tahap_urutan,
                metode_tahap_wajib, metode_tahap_tampil_vendor,
                created_by, updated_by, created_at, updated_at
            )
            VALUES (%L, %L, %L, %s, true, true, %L, %L, NOW(), NOW())
            ON CONFLICT (metode_id, tahap_id) DO UPDATE
            SET metode_tahap_urutan = EXCLUDED.metode_tahap_urutan
            $sql$,
            v_schema, v_instansi, v_metode, v_tahap, v_urut, v_actor, v_actor
        );
    END LOOP;

    -- ── vendor ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.vendor (
            vendor_id, instansi_id, vendor_nama, vendor_npwp, vendor_alamat,
            vendor_status, created_by, updated_by, created_at, updated_at
        )
        VALUES
            (%L, %L, 'PT Vendor Alfa MVP', '10.0.1.3-001.000', 'Jakarta', 'active', %L, %L, NOW(), NOW()),
            (%L, %L, 'PT Vendor Beta MVP', '10.0.1.3-002.000', 'Bandung', 'active', %L, %L, NOW(), NOW())
        ON CONFLICT (vendor_id) DO UPDATE
        SET vendor_status = 'active', updated_by = EXCLUDED.updated_by, updated_at = NOW()
        $sql$,
        v_schema,
        v_vendor_a, v_instansi, v_actor, v_actor,
        v_vendor_b, v_instansi, v_actor, v_actor
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.vendor_detail (vendor_id, instansi_id, vendor_bidang_usaha, created_by, created_at)
        VALUES (%L, %L, 'Pengadaan barang', %L, NOW()), (%L, %L, 'Pengadaan barang', %L, NOW())
        ON CONFLICT (vendor_id) DO NOTHING
        $sql$,
        v_schema, v_vendor_a, v_instansi, v_actor, v_vendor_b, v_instansi, v_actor
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.vendor_verifikasi (
            vendor_verifikasi_id, instansi_id, vendor_id, vendor_verifikasi_model,
            vendor_verifikasi_status, vendor_verifikasi_alasan, created_by, created_at
        )
        VALUES
            ('a19e0011-0000-4000-8000-000000000001', %L, %L, 'drt_simple', 'approved', 'Seed Plan 19', %L, NOW()),
            ('a19e0011-0000-4000-8000-000000000002', %L, %L, 'drt_simple', 'approved', 'Seed Plan 19', %L, NOW())
        ON CONFLICT (vendor_verifikasi_id) DO NOTHING
        $sql$,
        v_schema, v_instansi, v_vendor_a, v_actor, v_instansi, v_vendor_b, v_actor
    );

    -- ── usulan ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.usulan (
            usulan_id, instansi_id, metode_id, usulan_judul, usulan_deskripsi,
            usulan_hps, usulan_status, created_by, updated_by, approved_by, created_at, updated_at
        )
        VALUES (
            %L, %L, %L, 'Pengadaan ATK MVP Plan 19', 'Usulan happy-path verifikasi ujung-ke-ujung',
            150000000, 'disetujui', %L, %L, %L, NOW(), NOW()
        )
        ON CONFLICT (usulan_id) DO UPDATE
        SET usulan_status = 'disetujui', approved_by = EXCLUDED.approved_by, updated_at = NOW()
        $sql$,
        v_schema, v_usulan, v_instansi, v_metode, v_actor, v_actor, v_actor
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.usulan_detail (usulan_id, instansi_id, usulan_ruang_lingkup, usulan_justifikasi, created_by, created_at)
        VALUES (%L, %L, 'ATK kantor 12 bulan', 'Kebutuhan operasional', %L, NOW())
        ON CONFLICT (usulan_id) DO NOTHING
        $sql$,
        v_schema, v_usulan, v_instansi, v_actor
    );

    -- ── paket + tahap ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.paket (
            paket_id, instansi_id, usulan_id, metode_id, evaluasi_metode_id, paket_pic_user_id,
            paket_judul, paket_hps, paket_status, created_by, updated_by, created_at, updated_at
        )
        VALUES (
            %L, %L, %L, %L, %L, %L, 'Paket ATK MVP Plan 19', 150000000, 'selesai',
            %L, %L, NOW(), NOW()
        )
        ON CONFLICT (usulan_id) DO UPDATE
        SET paket_status = 'selesai', evaluasi_metode_id = EXCLUDED.evaluasi_metode_id, updated_at = NOW()
        $sql$,
        v_schema, v_paket, v_instansi, v_usulan, v_metode, v_eval, v_actor, v_actor, v_actor
    );
    EXECUTE format(
        $sql$ SELECT paket_id FROM %I.paket WHERE usulan_id = %L $sql$,
        v_schema, v_usulan
    ) INTO v_paket;

    EXECUTE format(
        $sql$
        INSERT INTO %I.paket_detail (
            paket_id, instansi_id, paket_tanggal_mulai, paket_tanggal_publish, paket_tanggal_selesai,
            created_by, created_at
        )
        VALUES (%L, %L, NOW() - INTERVAL '14 days', NOW() - INTERVAL '13 days', NOW() - INTERVAL '1 day', %L, NOW())
        ON CONFLICT (paket_id) DO NOTHING
        $sql$,
        v_schema, v_paket, v_instansi, v_actor
    );

    v_urut := 0;
    FOREACH v_kode IN ARRAY ARRAY[
        'aanwijzing', 'e_bidding', 'evaluasi', 'penetapan_pemenang',
        'po_spk', 'agreement', 'bast'
    ]
    LOOP
        v_urut := v_urut + 1;
        EXECUTE format($sql$ SELECT tahap_id FROM %I.md_tahap WHERE tahap_kode = %L $sql$, v_schema, v_kode) INTO v_tahap;
        v_pt := ('a19e0031-0000-4000-8000-00000000000' || v_urut::text)::uuid;
        EXECUTE format(
            $sql$
            INSERT INTO %I.paket_tahap (
                paket_tahap_id, instansi_id, paket_id, tahap_id, paket_tahap_urutan,
                paket_tahap_status, paket_tahap_dibuka_pada, paket_tahap_ditutup_pada,
                created_by, created_at
            )
            VALUES (%L, %L, %L, %L, %s, 'closed', NOW() - INTERVAL '10 days', NOW() - INTERVAL '1 day', %L, NOW())
            ON CONFLICT (paket_id, tahap_id) DO UPDATE
            SET paket_tahap_status = 'closed'
            $sql$,
            v_schema, v_pt, v_instansi, v_paket, v_tahap, v_urut, v_actor
        );
        IF v_kode = 'e_bidding' THEN
            EXECUTE format(
                $sql$ SELECT paket_tahap_id FROM %I.paket_tahap WHERE paket_id = %L AND tahap_id = %L $sql$,
                v_schema, v_paket, v_tahap
            ) INTO v_tahap_bid;
        END IF;
    END LOOP;

    -- ── bidding ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.bidding_ronde (
            bidding_ronde_id, tenant_id, paket_tahap_id, bidding_ronde_urutan, bidding_ronde_label,
            bidding_tipe_ronde_id, bidding_ronde_wajib_harga, bidding_ronde_mulai, bidding_ronde_selesai,
            bidding_ronde_status, created_by, updated_by, created_at, updated_at
        )
        VALUES (
            %L, %L, %L, 1, 'Ronde harga 1', %L, true,
            NOW() - INTERVAL '8 days', NOW() - INTERVAL '7 days', 'closed', %L, %L, NOW(), NOW()
        )
        ON CONFLICT (paket_tahap_id, bidding_ronde_urutan) DO UPDATE
        SET bidding_ronde_status = 'closed'
        $sql$,
        v_schema, v_ronde, v_instansi, v_tahap_bid, v_tipe_harga, v_actor, v_actor
    );
    EXECUTE format(
        $sql$ SELECT bidding_ronde_id FROM %I.bidding_ronde WHERE paket_tahap_id = %L AND bidding_ronde_urutan = 1 $sql$,
        v_schema, v_tahap_bid
    ) INTO v_ronde;

    EXECUTE format(
        $sql$
        INSERT INTO %I.bidding_ronde_peserta (
            bidding_ronde_peserta_id, tenant_id, bidding_ronde_id, vendor_id,
            bidding_ronde_peserta_status, created_by, created_at
        )
        VALUES
            ('a19e0042-0000-4000-8000-000000000001', %L, %L, %L, 'included', %L, NOW()),
            ('a19e0042-0000-4000-8000-000000000002', %L, %L, %L, 'included', %L, NOW())
        ON CONFLICT (bidding_ronde_id, vendor_id) DO NOTHING
        $sql$,
        v_schema, v_instansi, v_ronde, v_vendor_a, v_actor, v_instansi, v_ronde, v_vendor_b, v_actor
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.bidding_submission (
            bidding_submission_id, tenant_id, bidding_ronde_id, vendor_id,
            bidding_submission_harga, bidding_submission_disegel, bidding_submission_dikirim_pada,
            created_by, created_at
        )
        VALUES
            (%L, %L, %L, %L, 90000000, false, NOW() - INTERVAL '7 days', %L, NOW()),
            (%L, %L, %L, %L, 100000000, false, NOW() - INTERVAL '7 days', %L, NOW())
        ON CONFLICT (bidding_ronde_id, vendor_id) DO UPDATE
        SET bidding_submission_harga = EXCLUDED.bidding_submission_harga,
            bidding_submission_disegel = false
        $sql$,
        v_schema,
        v_sub_a, v_instansi, v_ronde, v_vendor_a, v_actor,
        v_sub_b, v_instansi, v_ronde, v_vendor_b, v_actor
    );

    -- ── evaluasi (lowest_price: Alfa rank 1) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.evaluasi_hasil (
            evaluasi_hasil_id, tenant_id, paket_id, vendor_id,
            evaluasi_hasil_nilai_akhir, evaluasi_hasil_rank, evaluasi_hasil_detail,
            evaluasi_hasil_dihitung_pada, created_by, created_at
        )
        VALUES
            ('a19e0050-0000-4000-8000-000000000001', %L, %L, %L, 90000000, 1,
             '{"formula":"lowest_price","harga":90000000}'::jsonb, NOW() - INTERVAL '6 days', %L, NOW()),
            ('a19e0050-0000-4000-8000-000000000002', %L, %L, %L, 100000000, 2,
             '{"formula":"lowest_price","harga":100000000}'::jsonb, NOW() - INTERVAL '6 days', %L, NOW())
        ON CONFLICT (paket_id, vendor_id) DO UPDATE
        SET evaluasi_hasil_rank = EXCLUDED.evaluasi_hasil_rank,
            evaluasi_hasil_nilai_akhir = EXCLUDED.evaluasi_hasil_nilai_akhir
        $sql$,
        v_schema, v_instansi, v_paket, v_vendor_a, v_actor, v_instansi, v_paket, v_vendor_b, v_actor
    );

    -- ── penetapan ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.penetapan (
            penetapan_id, instansi_id, paket_id, vendor_id_pemenang, penetapan_dasar_ranking,
            penetapan_status, created_by, updated_by, approved_by, created_at, updated_at
        )
        VALUES (
            %L, %L, %L, %L, '{"rank":1,"formula":"lowest_price"}'::jsonb,
            'ditetapkan', %L, %L, %L, NOW(), NOW()
        )
        ON CONFLICT (paket_id) DO UPDATE
        SET penetapan_status = 'ditetapkan', vendor_id_pemenang = EXCLUDED.vendor_id_pemenang
        $sql$,
        v_schema, v_penetapan, v_instansi, v_paket, v_vendor_a, v_actor, v_actor, v_actor
    );

    -- ── kontrak pola B ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.kontrak (
            kontrak_id, instansi_id, paket_id, vendor_id, kontrak_pola_penutupan,
            kontrak_nomor, kontrak_nilai, kontrak_mulai, kontrak_selesai, kontrak_status,
            created_by, updated_by, created_at, updated_at
        )
        VALUES (
            %L, %L, %L, %L, 'po_spk_agreement_bast', 'KTR-MVP-19-001', 90000000,
            CURRENT_DATE - 5, CURRENT_DATE + 360, 'selesai', %L, %L, NOW(), NOW()
        )
        ON CONFLICT (paket_id) DO UPDATE
        SET kontrak_status = 'selesai', kontrak_nilai = EXCLUDED.kontrak_nilai
        $sql$,
        v_schema, v_kontrak, v_instansi, v_paket, v_vendor_a, v_actor, v_actor
    );
    EXECUTE format($sql$ SELECT kontrak_id FROM %I.kontrak WHERE paket_id = %L $sql$, v_schema, v_paket) INTO v_kontrak;

    EXECUTE format(
        $sql$
        INSERT INTO %I.kontrak_versi (
            kontrak_versi_id, tenant_id, kontrak_id, kontrak_versi_nomor, kontrak_versi_tipe,
            kontrak_versi_url, created_by, created_at
        )
        VALUES ('a19e0071-0000-4000-8000-000000000001', %L, %L, 1, 'draft', '/storage/seed/lorem-ipsum.pdf', %L, NOW())
        ON CONFLICT (kontrak_id, kontrak_versi_nomor) DO NOTHING
        $sql$,
        v_schema, v_instansi, v_kontrak, v_actor
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.po_spk (
            po_spk_id, tenant_id, kontrak_id, po_spk_nominal, po_spk_ruang_lingkup,
            po_spk_termin, po_spk_status, created_by, created_at
        )
        VALUES (
            'a19e0072-0000-4000-8000-000000000001', %L, %L, 90000000, 'ATK 12 bulan',
            '[{"termin":1,"persen":100}]'::jsonb, 'selesai', %L, NOW()
        )
        ON CONFLICT (kontrak_id) DO NOTHING
        $sql$,
        v_schema, v_instansi, v_kontrak, v_actor
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.agreement (
            agreement_id, tenant_id, kontrak_id, agreement_url, agreement_tanggal_tanda_tangan,
            created_by, created_at
        )
        VALUES (
            'a19e0073-0000-4000-8000-000000000001', %L, %L, '/storage/seed/lorem-ipsum.pdf', CURRENT_DATE - 3, %L, NOW()
        )
        ON CONFLICT (kontrak_id) DO NOTHING
        $sql$,
        v_schema, v_instansi, v_kontrak, v_actor
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.bast (
            bast_id, tenant_id, kontrak_id, bast_dokumen_url, bast_dikirim_pada,
            bast_status, bast_pemeriksa_user_id, created_by, approved_by, created_at
        )
        VALUES (
            'a19e0074-0000-4000-8000-000000000001', %L, %L, '/storage/seed/lorem-ipsum.pdf', NOW() - INTERVAL '1 day',
            'approved', %L, %L, %L, NOW()
        )
        ON CONFLICT (bast_id) DO UPDATE
        SET bast_status = 'approved', approved_by = EXCLUDED.approved_by
        $sql$,
        v_schema, v_instansi, v_kontrak, v_actor, v_actor, v_actor
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.audit_log (
            audit_log_id, tenant_id, audit_log_tipe_entitas, audit_log_id_entitas,
            audit_log_aksi, audit_log_aktor_user_id, audit_log_sesudah, audit_log_waktu
        )
        VALUES
            ('a19e0080-0000-4000-8000-000000000001', %L, 'paket', %L, 'insert', %L,
             '{"judul":"Paket ATK MVP Plan 19"}'::jsonb, NOW() - INTERVAL '13 days'),
            ('a19e0080-0000-4000-8000-000000000002', %L, 'bast', 'a19e0074-0000-4000-8000-000000000001',
             'approve', %L, '{"status":"approved"}'::jsonb, NOW() - INTERVAL '1 day')
        ON CONFLICT (audit_log_id) DO NOTHING
        $sql$,
        v_schema, v_instansi, v_paket, v_actor, v_instansi, v_actor
    );

    RAISE NOTICE 'Plan 19 seed OK — tenant=% paket=% vendor_pemenang=Alfa', v_instansi, v_paket;
END $$;
