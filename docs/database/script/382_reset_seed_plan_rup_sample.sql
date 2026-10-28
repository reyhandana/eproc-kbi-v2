-- =============================================================================
-- 382 — Reset data paket RUP (plan_item) + seed contoh (approval tidak wajib)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: tabel plan / plan_item; master md_metode + md_jenis_pengadaan
--
-- Isi:
--   1) Lepas FK request/paket ke plan_item; hapus instance workflow PLAN_ITEM_*
--   2) Hapus semua plan_item; rapikan header plan kosong; pastikan 1 header RUP 2026 aktif
--   3) Seed 8 paket contoh: 6 draft + 2 disetujui (picklist longgar: draft|disetujui)
--
-- ⚠️ Mutasi: hapus data plan_item yang ada. Konfirmasi user sebelum eksekusi (rule 23).
--
--   ./script/run-pg-sql.sh docs/database/script/382_reset_seed_plan_rup_sample.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_instansi uuid;
    v_admin text;
    v_plan uuid;
    v_tahun int := 2026;
    v_jenis uuid;
    v_n_del int := 0;
    v_n_rup int := 0;
    v_n_wf int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.plan_item', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.plan_item tidak ditemukan.', v_schema;
    END IF;

    SELECT tenant_id INTO v_instansi FROM md_metode ORDER BY created_at LIMIT 1;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Master metode pengadaan belum ada.';
    END IF;
    SELECT user_id INTO v_admin FROM fw_users WHERE username = 'admin' LIMIT 1;
    IF v_admin IS NULL OR v_admin = '' THEN
        SELECT user_id INTO v_admin
          FROM fw_users
         ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
         LIMIT 1;
    END IF;
    SELECT jenis_pengadaan_id INTO v_jenis
      FROM md_jenis_pengadaan WHERE instansi_id = v_instansi ORDER BY created_at LIMIT 1;

    -- ── 1) Lepas rujukan domain ke plan_item ──
    IF to_regclass(format('%I.request', v_schema)) IS NOT NULL THEN
        UPDATE request SET plan_item_id = NULL WHERE plan_item_id IS NOT NULL;
    END IF;
    IF to_regclass(format('%I.paket', v_schema)) IS NOT NULL THEN
        UPDATE paket SET plan_item_id = NULL WHERE plan_item_id IS NOT NULL;
    END IF;
    IF to_regclass(format('%I.paket_item_source', v_schema)) IS NOT NULL THEN
        DELETE FROM paket_item_source WHERE plan_item_id IS NOT NULL;
    END IF;

    -- ── 1b) Bersihkan instance workflow paket RUP (jika ada) ──
    IF to_regclass(format('%I.workflow_instances', v_schema)) IS NOT NULL THEN
        CREATE TEMP TABLE _wf_plan (id uuid PRIMARY KEY) ON COMMIT DROP;
        INSERT INTO _wf_plan (id)
        SELECT i.id
          FROM workflow_instances i
         WHERE i.workflow_key::text IN ('PLAN_ITEM_APPROVAL', 'PLAN_APPROVAL')
            OR i.entity_id IN (SELECT plan_item_id::text FROM plan_item);

        IF EXISTS (SELECT 1 FROM _wf_plan) THEN
            IF to_regclass(format('%I.workflow_tasks', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_tasks t USING _wf_plan w WHERE t.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_decisions', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_decisions d USING _wf_plan w WHERE d.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_execution_tokens', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_execution_tokens x USING _wf_plan w WHERE x.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_instance_nodes', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_instance_nodes n USING _wf_plan w WHERE n.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_instance_edges', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_instance_edges e USING _wf_plan w WHERE e.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_route_decisions', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_route_decisions r USING _wf_plan w WHERE r.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_outbox_events', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_outbox_events o USING _wf_plan w WHERE o.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_inbox_receipts', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_inbox_receipts r USING _wf_plan w WHERE r.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_audit_logs', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_audit_logs a USING _wf_plan w WHERE a.instance_id = w.id;
            END IF;
            DELETE FROM workflow_instances i USING _wf_plan w WHERE i.id = w.id;
            GET DIAGNOSTICS v_n_wf = ROW_COUNT;
        END IF;
    END IF;

    -- ── 2) Hapus semua paket + header kosong ──
    DELETE FROM plan_item;
    GET DIAGNOSTICS v_n_del = ROW_COUNT;

    DELETE FROM plan p
     WHERE NOT EXISTS (SELECT 1 FROM plan_item i WHERE i.plan_id = p.plan_id);

    SELECT plan_id INTO v_plan
      FROM plan
     WHERE instansi_id = v_instansi AND plan_tipe = 'rup' AND plan_tahun = v_tahun AND plan_status = 'aktif'
     ORDER BY created_at
     LIMIT 1;
    IF v_plan IS NULL THEN
        v_plan := gen_random_uuid();
        INSERT INTO plan (
            plan_id, tenant_id, plan_tipe, plan_tahun, unit_id, plan_status,
            created_by, updated_by, approved_by
        ) VALUES (
            v_plan, v_instansi, 'rup', v_tahun, 'DIR-PENG', 'aktif',
            v_admin, v_admin, v_admin
        );
    END IF;

    -- ── 3) Seed contoh (6 draft + 2 disetujui) ──
    CREATE TEMP TABLE _seed_rup (
        n int PRIMARY KEY,
        nama text NOT NULL,
        unit text,
        status text NOT NULL,
        pagu numeric NOT NULL,
        volume numeric,
        satuan text,
        sumber text,
        uraian text,
        tgl_mulai date,
        tgl_kontrak date,
        pic text
    ) ON COMMIT DROP;

    INSERT INTO _seed_rup VALUES
        (1, 'Contoh RUP 1 – Pengadaan Laptop Operasional Kantor', 'Direktorat Pengadaan', 'draft',
         450000000, 30, 'unit', 'RKAP 2026',
         'Laptop untuk staf operasional; siap dipilih di Purchase Request tanpa menunggu approval RUP.',
         DATE '2026-11-03', DATE '2026-12-10', 'Perencana Dummy'),
        (2, 'Contoh RUP 2 – Pengadaan Alat Tulis Kantor Semester II', 'Bagian Administrasi Pengadaan', 'draft',
         85000000, 12, 'paket', 'RKAP 2026',
         'ATK semester II — status draft boleh dipakai picklist PR/paket.',
         DATE '2026-10-20', DATE '2026-11-25', 'Perencana Dummy'),
        (3, 'Contoh RUP 3 – Jasa Pemeliharaan Gedung Kantor Pusat', 'Bagian Pelaksanaan Pengadaan', 'draft',
         720000000, 12, 'bulan', 'RKAP 2026',
         'Pemeliharaan gedung pusat; kontrak tahunan.',
         DATE '2026-11-10', DATE '2027-01-05', 'Perencana Dummy'),
        (4, 'Contoh RUP 4 – Pengadaan Server dan Perangkat Jaringan', 'Direktorat Keuangan', 'draft',
         1250000000, 6, 'unit', 'RKAP 2026',
         'Server dan perangkat jaringan data center.',
         DATE '2026-11-17', DATE '2027-01-20', 'Perencana Dummy'),
        (5, 'Contoh RUP 5 – Jasa Konsultan Penyusunan Standar Prosedur', 'Bagian Perencanaan Pengadaan', 'draft',
         310000000, 1, 'paket', 'RKAP 2026',
         'Konsultan penyusunan SOP pengadaan.',
         DATE '2026-11-05', DATE '2026-12-20', 'Perencana Dummy'),
        (6, 'Contoh RUP 6 – Pengadaan Furnitur Ruang Rapat', 'Bagian Anggaran', 'draft',
         160000000, 1, 'paket', 'RKAP 2026',
         'Furnitur ruang rapat lantai 3.',
         DATE '2026-10-27', DATE '2026-12-01', 'Perencana Dummy'),
        (7, 'Contoh RUP 7 – Pengadaan Lisensi Perangkat Lunak Perkantoran', 'Subbagian Perencanaan dan RUP', 'disetujui',
         275000000, 150, 'lisensi', 'RKAP 2026',
         'Contoh paket sudah disetujui (opsional); tetap boleh dipilih di PR.',
         DATE '2026-11-08', DATE '2026-12-15', 'Perencana Dummy'),
        (8, 'Contoh RUP 8 – Jasa Audit Sistem Informasi', 'Direktorat Keuangan', 'disetujui',
         420000000, 1, 'paket', 'RKAP 2026',
         'Contoh paket disetujui untuk uji filter status Disetujui.',
         DATE '2026-11-24', DATE '2027-01-15', 'Perencana Dummy');

    WITH metode AS (
        SELECT metode_id, row_number() OVER (ORDER BY metode_nama) - 1 AS idx, count(*) OVER () AS total
          FROM md_metode WHERE instansi_id = v_instansi
    )
    INSERT INTO plan_item (
        plan_item_id, plan_id, tenant_id, plan_item_nama, plan_item_pagu, plan_item_saldo, plan_item_status,
        plan_item_kode, plan_item_unit, jenis_pengadaan_id, metode_id, plan_item_volume, plan_item_satuan,
        plan_item_sumber_anggaran, plan_item_uraian, plan_item_tgl_mulai_pengadaan, plan_item_tgl_target_kontrak,
        plan_item_pic, created_by, updated_by, approved_by
    )
    SELECT
        gen_random_uuid(),
        v_plan,
        v_instansi,
        s.nama,
        s.pagu,
        s.pagu,
        s.status,
        'RUP-' || v_tahun || '-' || lpad(s.n::text, 4, '0'),
        s.unit,
        v_jenis,
        (SELECT m.metode_id FROM metode m WHERE m.idx = (s.n - 1) % NULLIF(m.total, 0) LIMIT 1),
        s.volume,
        s.satuan,
        s.sumber,
        s.uraian,
        s.tgl_mulai,
        s.tgl_kontrak,
        s.pic,
        v_admin,
        v_admin,
        CASE WHEN s.status = 'disetujui' THEN v_admin ELSE NULL END
    FROM _seed_rup s;
    GET DIAGNOSTICS v_n_rup = ROW_COUNT;

    RAISE NOTICE '382: hapus plan_item %, workflow plan %, seed RUP % (6 draft + 2 disetujui); schema %.',
        v_n_del, v_n_wf, v_n_rup, v_schema;
END $$;
