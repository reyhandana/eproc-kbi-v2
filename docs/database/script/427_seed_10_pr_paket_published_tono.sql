-- =============================================================================
-- 427 — Seed 10 Purchase Request (konseptor tono) → Paket Pengadaan published
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Isi (UUID prefiks a427, nomor PR-/PRQ-{tahun}-0421..0430):
--   • 10 PR status disetujui, pengusul/konseptor = tono (Backend Software Engineer)
--   • Alur PURCHASE_REQUEST_APPROVAL selesai:
--       Kepala Unit (siti) → Kepala Divisi (budi)
--       → Direktur (dewi) hanya bila HPS ≥ 500 juta
--   • 10 Paket pola pr_langsung status published (dibentuk ani, direview hari)
--   • Alur PROCUREMENT_REQUEST_APPROVAL selesai: REVIEW_HEAD (hari) → publish
--   • Pengumuman resmi (paket_pengumuman status diterbitkan) agar tampil di /front
--
-- Idempoten: hapus dulu entitas a427*, lalu insert ulang.
-- Prasyarat: user tono/siti/budi/dewi/hari/ani + jabatan; workflow 379 + 409;
--            md_metode, md_jenis_pengadaan, vendor aktif.
-- Tidak menyentuh PR-2026-0001 / PRQ-2026-0001 yang sudah ada.
--
-- Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/427_seed_10_pr_paket_published_tono.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_instansi uuid;
    v_tahun int := EXTRACT(YEAR FROM CURRENT_DATE)::int;
    v_tahun_txt text := to_char(CURRENT_DATE, 'YYYY');

    v_tono text;
    v_tono_nama text;
    v_tono_uj uuid;
    v_org uuid;
    v_org_kode text;
    v_org_nama text;
    v_jabatan_id uuid;
    v_jabatan_nama text;

    v_siti text;
    v_budi text;
    v_dewi text;
    v_hari text;
    v_ani text;

    v_jenis_barang uuid;
    v_jenis_jasa uuid;

    v_pr_def uuid;
    v_pr_ver uuid;
    v_pr_unit uuid;
    v_pr_div uuid;
    v_pr_dir uuid;

    v_pkt_def uuid;
    v_pkt_ver uuid;
    v_pkt_head uuid;

    v_vend uuid[];
    v_n int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.request', v_schema)) IS NULL
        OR to_regclass(format('%I.paket', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel request/paket belum ada.';
    END IF;
    IF to_regclass(format('%I.workflow_instances', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel workflow belum ada. Jalankan 371 + 379 + 409 dulu.';
    END IF;

    SELECT tenant_id INTO v_instansi FROM instansi WHERE instansi_kode = '1' LIMIT 1;
    IF v_instansi IS NULL THEN
        SELECT tenant_id INTO v_instansi FROM organisasi LIMIT 1;
    END IF;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Tenant/organisasi belum ada.';
    END IF;

    -- ── Aktor ──
    SELECT u.user_id, u.nama INTO v_tono, v_tono_nama
      FROM fw_users u
     WHERE lower(u.username) = 'tono' AND COALESCE(u.active, 1) <> 0
     LIMIT 1;
    IF v_tono IS NULL THEN
        RAISE EXCEPTION 'User tono tidak ditemukan / tidak aktif.';
    END IF;

    SELECT uj.user_jabatan_id, uj.organisasi_id, uj.organisasi_kode, uj.organisasi_nama,
           uj.jabatan_id, uj.jabatan_nama
      INTO v_tono_uj, v_org, v_org_kode, v_org_nama, v_jabatan_id, v_jabatan_nama
      FROM user_jabatan uj
     WHERE uj.user_id = v_tono AND uj.active = 1 AND uj.is_primary = 1
     LIMIT 1;
    IF v_tono_uj IS NULL OR v_org IS NULL THEN
        RAISE EXCEPTION 'Penempatan jabatan tono tidak ditemukan.';
    END IF;
    v_tono_nama := COALESCE(NULLIF(trim(v_tono_nama), ''), 'Tono Wibowo');
    v_org_kode := COALESCE(NULLIF(trim(v_org_kode), ''), '1.01.01.01');
    IF v_org_nama IS NULL THEN
        SELECT organisasi_nama INTO v_org_nama FROM organisasi WHERE organisasi_id = v_org;
    END IF;
    IF v_jabatan_nama IS NULL AND v_jabatan_id IS NOT NULL THEN
        SELECT jabatan_nama INTO v_jabatan_nama FROM jabatan WHERE jabatan_id = v_jabatan_id;
    END IF;

    SELECT user_id INTO v_siti FROM fw_users WHERE lower(username) = 'siti' AND COALESCE(active, 1) <> 0 LIMIT 1;
    SELECT user_id INTO v_budi FROM fw_users WHERE lower(username) = 'budi' AND COALESCE(active, 1) <> 0 LIMIT 1;
    SELECT user_id INTO v_dewi FROM fw_users WHERE lower(username) = 'dewi' AND COALESCE(active, 1) <> 0 LIMIT 1;
    SELECT user_id INTO v_hari FROM fw_users WHERE lower(username) = 'hari' AND COALESCE(active, 1) <> 0 LIMIT 1;
    SELECT user_id INTO v_ani  FROM fw_users WHERE lower(username) = 'ani'  AND COALESCE(active, 1) <> 0 LIMIT 1;
    IF v_siti IS NULL OR v_budi IS NULL OR v_hari IS NULL OR v_ani IS NULL THEN
        RAISE EXCEPTION 'User siti/budi/hari/ani wajib ada (alur approval).';
    END IF;
    v_dewi := COALESCE(v_dewi, v_budi);

    SELECT jenis_pengadaan_id INTO v_jenis_barang
      FROM md_jenis_pengadaan WHERE jenis_pengadaan_nama ILIKE 'Barang' LIMIT 1;
    SELECT jenis_pengadaan_id INTO v_jenis_jasa
      FROM md_jenis_pengadaan WHERE jenis_pengadaan_nama ILIKE 'Jasa Lainnya' LIMIT 1;
    v_jenis_barang := COALESCE(v_jenis_barang, (SELECT jenis_pengadaan_id FROM md_jenis_pengadaan ORDER BY 1 LIMIT 1));
    v_jenis_jasa := COALESCE(v_jenis_jasa, v_jenis_barang);

    -- Workflow PR terbit
    SELECT d.id, v.id INTO v_pr_def, v_pr_ver
      FROM workflow_definitions d
      JOIN workflow_versions v ON v.definition_id = d.id AND v.tenant_id = d.tenant_id
     WHERE d.tenant_id = v_instansi AND d.workflow_key = 'PURCHASE_REQUEST_APPROVAL'
       AND d.is_enabled = 1 AND v.status = 'published'
     ORDER BY v.version_no DESC
     LIMIT 1;
    IF v_pr_def IS NULL THEN
        RAISE EXCEPTION 'Workflow PURCHASE_REQUEST_APPROVAL belum terbit. Jalankan 379 dulu.';
    END IF;
    SELECT id INTO v_pr_unit FROM workflow_nodes WHERE version_id = v_pr_ver AND node_key = 'UNIT_HEAD';
    SELECT id INTO v_pr_div  FROM workflow_nodes WHERE version_id = v_pr_ver AND node_key = 'DIVISION_HEAD';
    SELECT id INTO v_pr_dir  FROM workflow_nodes WHERE version_id = v_pr_ver AND node_key = 'DIRECTOR_APPROVAL';
    IF v_pr_unit IS NULL OR v_pr_div IS NULL THEN
        RAISE EXCEPTION 'Node UNIT_HEAD / DIVISION_HEAD tidak ditemukan pada alur PR.';
    END IF;

    -- Workflow review paket terbit
    SELECT d.id, v.id INTO v_pkt_def, v_pkt_ver
      FROM workflow_definitions d
      JOIN workflow_versions v ON v.definition_id = d.id AND v.tenant_id = d.tenant_id
     WHERE d.tenant_id = v_instansi AND d.workflow_key = 'PROCUREMENT_REQUEST_APPROVAL'
       AND d.is_enabled = 1 AND v.status = 'published'
     ORDER BY v.version_no DESC
     LIMIT 1;
    IF v_pkt_def IS NULL THEN
        RAISE EXCEPTION 'Workflow PROCUREMENT_REQUEST_APPROVAL belum terbit. Jalankan 409 dulu.';
    END IF;
    SELECT id INTO v_pkt_head FROM workflow_nodes WHERE version_id = v_pkt_ver AND node_key = 'REVIEW_HEAD';
    IF v_pkt_head IS NULL THEN
        RAISE EXCEPTION 'Node REVIEW_HEAD tidak ditemukan pada alur review paket.';
    END IF;

    SELECT array_agg(vendor_id) INTO v_vend FROM (
        SELECT vendor_id FROM vendor
         WHERE instansi_id = v_instansi AND vendor_status = 'active'
         ORDER BY vendor_id LIMIT 3
    ) s;
    v_vend := COALESCE(v_vend, ARRAY[]::uuid[]);

    -- ══════════════════════════════════════════════════════════
    -- Spesifikasi 10 PR → 10 paket published
    -- ══════════════════════════════════════════════════════════
    CREATE TEMP TABLE _s427 ON COMMIT DROP AS
    SELECT x.idx,
           format('a4270001-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS request_id,
           format('a4270002-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS lingkup_id,
           format('a4270003-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS item_id,
           format('a4270020-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS paket_id,
           format('a4270021-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS paket_item_id,
           format('a4270100-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS pr_wf_id,
           format('a4270101-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS pr_n_unit,
           format('a4270102-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS pr_n_div,
           format('a4270103-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS pr_n_dir,
           format('a4270111-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS pr_t_unit,
           format('a4270112-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS pr_t_div,
           format('a4270113-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS pr_t_dir,
           format('a4270200-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS pkt_wf_id,
           format('a4270201-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS pkt_n_head,
           format('a4270211-0001-4000-8000-%s', lpad(x.idx::text, 12, '0'))::uuid AS pkt_t_head,
           'PR-'  || v_tahun_txt || '-' || lpad((420 + x.idx)::text, 4, '0') AS request_nomor,
           'PRQ-' || v_tahun_txt || '-' || lpad((420 + x.idx)::text, 4, '0') AS paket_kode,
           x.metode_kode, x.jenis_kode, x.judul, x.uraian,
           x.item_nama, x.spek, x.qty, x.satuan, x.harga,
           round(x.qty * x.harga, 2) AS subtotal,
           (x.qty * x.harga) >= 500000000 AS butuh_direktur,
           x.tkdn, x.vendor_n, x.prioritas,
           x.dibuat::timestamptz AS dibuat,
           (x.dibuat::timestamptz + interval '2 days') AS t_unit,
           (x.dibuat::timestamptz + interval '3 days') AS t_div,
           (x.dibuat::timestamptz + interval '4 days') AS t_dir,
           (x.dibuat::timestamptz + interval '5 days') AS t_paket,
           (x.dibuat::timestamptz + interval '6 days') AS t_submit_paket,
           (x.dibuat::timestamptz + interval '7 days') AS t_publish
      FROM (VALUES
        (1, 'tender', 'barang',
            'Pengadaan Server Aplikasi Rack 2U',
            'Server aplikasi untuk layanan e-procurement dan integrasi internal.',
            'Server Rack 2U', 'Xeon 16 core, RAM 128GB, SSD 2TB, garansi 3 tahun',
            2, 'unit', 260000000, 40, 0, 'Mendesak',
            '2026-09-18 09:00:00+07'),
        (2, 'tender', 'barang',
            'Pengadaan Storage NAS 48TB',
            'Penyimpanan dokumen pengadaan, arsip, dan cadangan harian.',
            'Storage NAS 48TB', 'RAID-6, 10GbE, garansi 3 tahun',
            1, 'unit', 180000000, 40, 0, 'Normal',
            '2026-09-19 10:00:00+07'),
        (3, 'tender-terbatas', 'barang',
            'Pengadaan Switch Jaringan Access 48 Port',
            'Peremajaan switch access lantai kerja gedung utama.',
            'Switch Access 48 Port PoE+', 'Layer 2/3 lite, 4x SFP+, rack mount',
            10, 'unit', 18000000, 40, 3, 'Normal',
            '2026-09-20 09:30:00+07'),
        (4, 'pengadaan-langsung', 'barang',
            'Pengadaan Laptop Pengembangan Backend',
            'Laptop kerja tim backend untuk pengembangan dan uji integrasi.',
            'Laptop bisnis 14 inci', 'Intel/AMD 16GB RAM, SSD 512GB, garansi 2 tahun',
            5, 'unit', 16000000, 35, 2, 'Normal',
            '2026-09-22 08:00:00+07'),
        (5, 'penunjukan-langsung', 'barang',
            'Pengadaan Workstation QA dan Testing',
            'Workstation untuk otomatisasi uji dan regresi aplikasi pengadaan.',
            'Workstation tower', '32GB RAM, SSD 1TB, GPU entry, monitor 27 inci',
            4, 'unit', 22000000, 30, 1, 'Normal',
            '2026-09-23 11:00:00+07'),
        (6, 'tender-terbatas', 'jasa',
            'Jasa Pemeliharaan AC Ruang Server',
            'Pemeliharaan berkala AC precision ruang server selama 12 bulan.',
            'Jasa pemeliharaan AC (per bulan)', '8 unit AC, 1 kunjungan per bulan + darurat',
            12, 'bulan', 9000000, 0, 2, 'Normal',
            '2026-09-24 09:00:00+07'),
        (7, 'penunjukan-langsung', 'jasa',
            'Jasa Konsultan Audit Keamanan Aplikasi',
            'Audit keamanan aplikasi e-procurement oleh konsultan independen.',
            'Jasa audit keamanan informasi', 'Penetration test + laporan rekomendasi',
            1, 'paket', 85000000, 0, 1, 'Mendesak',
            '2026-09-25 13:00:00+07'),
        (8, 'tender', 'barang',
            'Pengadaan UPS Data Center Lantai 2',
            'UPS cadangan untuk rak server lantai 2 agar layanan tidak putus.',
            'UPS 10 kVA', 'Online double conversion, baterai 15 menit',
            2, 'unit', 47500000, 40, 0, 'Mendesak',
            '2026-09-26 09:15:00+07'),
        (9, 'pengadaan-langsung', 'jasa',
            'Langganan Lisensi IDE dan Perangkat CI',
            'Lisensi tahunan IDE, linter, dan perangkat continuous integration.',
            'Lisensi IDE + CI (per pengguna)', '1 tahun, termasuk pembaruan minor',
            20, 'lisensi', 2500000, 0, 2, 'Normal',
            '2026-09-28 10:00:00+07'),
        (10, 'tender', 'barang',
            'Pengadaan Server GPU Inferensi AI',
            'Server GPU untuk inferensi model internal (klasifikasi dokumen).',
            'Server GPU 4U', '2x GPU 48GB, RAM 256GB, NVMe 4TB, garansi 3 tahun',
            2, 'unit', 310000000, 25, 0, 'Mendesak',
            '2026-09-29 08:30:00+07')
      ) AS x(idx, metode_kode, jenis_kode, judul, uraian, item_nama, spek,
             qty, satuan, harga, tkdn, vendor_n, prioritas, dibuat);

    -- Waktu keputusan terakhir PR (direktur bila perlu, selain itu kadiv)
    ALTER TABLE _s427 ADD COLUMN t_pr_selesai timestamptz;
    ALTER TABLE _s427 ADD COLUMN pr_approver text;
    UPDATE _s427 SET
        t_pr_selesai = CASE WHEN butuh_direktur THEN t_dir ELSE t_div END,
        pr_approver = CASE WHEN butuh_direktur THEN v_dewi ELSE v_budi END;

    -- ══════════════════════════════════════════════════════════
    -- Hapus seed 427 lama (anak → induk)
    -- ══════════════════════════════════════════════════════════
    CREATE TEMP TABLE _s427_old_pr ON COMMIT DROP AS
    SELECT request_id FROM request
     WHERE request_id IN (SELECT request_id FROM _s427)
        OR request_nomor IN (SELECT request_nomor FROM _s427);
    CREATE TEMP TABLE _s427_old_pkt ON COMMIT DROP AS
    SELECT paket_id FROM paket
     WHERE paket_id IN (SELECT paket_id FROM _s427)
        OR paket_kode IN (SELECT paket_kode FROM _s427);

    CREATE TEMP TABLE _s427_wf ON COMMIT DROP AS
    SELECT i.id
      FROM workflow_instances i
     WHERE i.id::text LIKE 'a42701%'
        OR i.id::text LIKE 'a42702%'
        OR i.entity_id IN (SELECT request_id::text FROM _s427_old_pr)
        OR i.entity_id IN (SELECT paket_id::text FROM _s427_old_pkt);

    IF EXISTS (SELECT 1 FROM _s427_wf) THEN
        IF to_regclass(format('%I.workflow_decisions', v_schema)) IS NOT NULL THEN
            DELETE FROM workflow_decisions d
             USING workflow_tasks t, _s427_wf w
             WHERE d.task_id = t.id AND t.instance_id = w.id;
        END IF;
        IF to_regclass(format('%I.workflow_tasks', v_schema)) IS NOT NULL THEN
            DELETE FROM workflow_tasks t USING _s427_wf w WHERE t.instance_id = w.id;
        END IF;
        IF to_regclass(format('%I.workflow_execution_tokens', v_schema)) IS NOT NULL THEN
            DELETE FROM workflow_execution_tokens x USING _s427_wf w WHERE x.instance_id = w.id;
        END IF;
        IF to_regclass(format('%I.workflow_instance_edges', v_schema)) IS NOT NULL THEN
            DELETE FROM workflow_instance_edges e USING _s427_wf w WHERE e.instance_id = w.id;
        END IF;
        IF to_regclass(format('%I.workflow_instance_nodes', v_schema)) IS NOT NULL THEN
            DELETE FROM workflow_instance_nodes n USING _s427_wf w WHERE n.instance_id = w.id;
        END IF;
        IF to_regclass(format('%I.workflow_route_decisions', v_schema)) IS NOT NULL THEN
            DELETE FROM workflow_route_decisions r USING _s427_wf w WHERE r.instance_id = w.id;
        END IF;
        IF to_regclass(format('%I.workflow_adhoc_requests', v_schema)) IS NOT NULL THEN
            DELETE FROM workflow_adhoc_requests a USING _s427_wf w WHERE a.instance_id = w.id;
        END IF;
        IF to_regclass(format('%I.workflow_inbox_receipts', v_schema)) IS NOT NULL
           AND to_regclass(format('%I.workflow_outbox_events', v_schema)) IS NOT NULL THEN
            DELETE FROM workflow_inbox_receipts r
             WHERE r.event_id IN (
                SELECT o.id FROM workflow_outbox_events o
                JOIN _s427_wf w ON o.aggregate_id = w.id
             );
        END IF;
        IF to_regclass(format('%I.workflow_outbox_events', v_schema)) IS NOT NULL THEN
            DELETE FROM workflow_outbox_events o USING _s427_wf w WHERE o.aggregate_id = w.id;
        END IF;
        IF to_regclass(format('%I.workflow_audit_logs', v_schema)) IS NOT NULL THEN
            DELETE FROM workflow_audit_logs a USING _s427_wf w WHERE a.instance_id = w.id;
        END IF;
        DELETE FROM workflow_instances i USING _s427_wf w WHERE i.id = w.id;
    END IF;

    IF to_regclass(format('%I.audit_log', v_schema)) IS NOT NULL THEN
        DELETE FROM audit_log
         WHERE audit_log_id_entitas IN (
            SELECT request_id FROM _s427_old_pr
            UNION
            SELECT paket_id FROM _s427_old_pkt
         );
    END IF;

    -- Paket dulu (paket_item_source RESTRICT ke request_lingkup_item)
    DELETE FROM paket WHERE paket_id IN (SELECT paket_id FROM _s427_old_pkt);

    DELETE FROM request_vendor WHERE request_id IN (SELECT request_id FROM _s427_old_pr);
    DELETE FROM request_tim WHERE request_id IN (SELECT request_id FROM _s427_old_pr);
    DELETE FROM request_dokumen WHERE request_id IN (SELECT request_id FROM _s427_old_pr);
    DELETE FROM request_detail WHERE request_id IN (SELECT request_id FROM _s427_old_pr);
    DELETE FROM request_lingkup_item WHERE request_lingkup_id IN (
        SELECT request_lingkup_id FROM request_lingkup
         WHERE request_id IN (SELECT request_id FROM _s427_old_pr));
    DELETE FROM request_lingkup WHERE request_id IN (SELECT request_id FROM _s427_old_pr);
    DELETE FROM request WHERE request_id IN (SELECT request_id FROM _s427_old_pr);

    -- ══════════════════════════════════════════════════════════
    -- A. Purchase Request disetujui (konseptor tono)
    -- ══════════════════════════════════════════════════════════
    INSERT INTO request (
        request_id, unit_id, organisasi_id, organisasi_nama,
        metode_id, jenis_pengadaan_id,
        request_judul, request_deskripsi, request_hps, request_status, request_nomor,
        request_tanggal, request_pic, request_kategori, request_lokasi, request_sumber_anggaran,
        request_pagu, request_saldo_reserved, request_prioritas, request_tanggal_dibutuhkan,
        request_punya_calon_vendor, created_by, updated_by, approved_by,
        created_at, updated_at,
        request_reviewed_at, request_reviewed_by,
        user_id, user_jabatan_id, jabatan_id, jabatan_nama,
        pengusul_organisasi_id, pengusul_organisasi_nama
    )
    SELECT s.request_id, v_org_kode, v_org, v_org_nama,
           m.metode_id,
           CASE WHEN s.jenis_kode = 'jasa' THEN v_jenis_jasa ELSE v_jenis_barang END,
           s.judul, s.uraian, s.subtotal, 'disetujui', s.request_nomor,
           s.dibuat::date, v_tono_nama,
           CASE WHEN s.jenis_kode = 'jasa' THEN 'Jasa' ELSE 'Barang' END,
           'Kantor Pusat', 'RKAT ' || v_tahun_txt || ' - Operasional',
           round(s.subtotal * 1.05, 2), false, s.prioritas, (s.t_publish::date + 45),
           (s.vendor_n > 0), v_tono, s.pr_approver, s.pr_approver,
           s.dibuat, s.t_pr_selesai,
           s.t_pr_selesai, s.pr_approver,
           v_tono, v_tono_uj, v_jabatan_id, v_jabatan_nama,
           v_org, v_org_nama
      FROM _s427 s
      JOIN md_metode m ON m.metode_kode = s.metode_kode AND m.tenant_id = v_instansi;

    INSERT INTO request_detail (
        request_id, request_target_pelaksanaan, request_jangka_waktu,
        request_jenis_kontrak, request_cara_pembayaran, created_by, updated_by
    )
    SELECT request_id, 'Triwulan IV ' || v_tahun_txt, '60 hari kalender',
           'harga-satuan', 'Pembayaran setelah serah terima sesuai berita acara.',
           v_tono, v_tono
      FROM _s427;

    INSERT INTO request_lingkup (
        request_lingkup_id, request_id, request_lingkup_nama,
        request_lingkup_uraian, request_lingkup_urutan, created_by, updated_by
    )
    SELECT lingkup_id, request_id, item_nama, uraian, 1, v_tono, v_tono
      FROM _s427;

    INSERT INTO request_lingkup_item (
        request_lingkup_item_id, request_lingkup_id,
        request_lingkup_item_nama, request_lingkup_item_spesifikasi,
        request_lingkup_item_qty, request_lingkup_item_satuan,
        request_lingkup_item_harga_satuan, request_lingkup_item_subtotal,
        request_lingkup_item_urutan, created_by, updated_by
    )
    SELECT item_id, lingkup_id, item_nama, spek, qty, satuan, harga, subtotal, 1, v_tono, v_tono
      FROM _s427;

    -- ── Workflow PR selesai ──
    INSERT INTO workflow_instances (
        id, tenant_id, definition_id, version_id, workflow_key, module_key,
        entity_type, entity_id, status, outcome, started_by, started_at, completed_at,
        context_snapshot_json, lock_version, idempotency_key, correlation_id,
        created_at, updated_at
    )
    SELECT s.pr_wf_id, v_instansi, v_pr_def, v_pr_ver,
           'PURCHASE_REQUEST_APPROVAL', 'PROCUREMENT',
           'PURCHASE_REQUEST', s.request_id::text,
           'COMPLETED', 'APPROVED', v_tono, s.dibuat + interval '1 day', s.t_pr_selesai,
           jsonb_build_object(
               'amount', s.subtotal,
               'requester_id', v_tono,
               'origin_unit_id', v_org,
               'origin_unit_kode', v_org_kode,
               'actor_user_jabatan_id', v_tono_uj
           ),
           1, 'request:' || s.request_id::text || ':submit',
           'request-' || s.request_id::text,
           s.dibuat + interval '1 day', s.t_pr_selesai
      FROM _s427 s;

    UPDATE request r
       SET workflow_instance_id = s.pr_wf_id
      FROM _s427 s
     WHERE r.request_id = s.request_id;

    INSERT INTO workflow_instance_nodes (
        id, instance_id, tenant_id, definition_node_id, node_key, node_type, label,
        source, status, started_at, ended_at, created_by, created_at
    )
    SELECT s.pr_n_unit, s.pr_wf_id, v_instansi, v_pr_unit, 'UNIT_HEAD', 'APPROVAL',
           'Persetujuan Kepala Unit', 'DEFINITION', 'DONE',
           s.t_unit - interval '30 minutes', s.t_unit, v_tono, s.dibuat + interval '1 day'
      FROM _s427 s
    UNION ALL
    SELECT s.pr_n_div, s.pr_wf_id, v_instansi, v_pr_div, 'DIVISION_HEAD', 'APPROVAL',
           'Persetujuan Kepala Divisi', 'DEFINITION', 'DONE',
           s.t_div - interval '30 minutes', s.t_div, v_tono, s.t_unit
      FROM _s427 s
    UNION ALL
    SELECT s.pr_n_dir, s.pr_wf_id, v_instansi, v_pr_dir, 'DIRECTOR_APPROVAL', 'APPROVAL',
           'Persetujuan Direktur', 'DEFINITION', 'DONE',
           s.t_dir - interval '30 minutes', s.t_dir, v_tono, s.t_div
      FROM _s427 s
     WHERE s.butuh_direktur AND v_pr_dir IS NOT NULL;

    INSERT INTO workflow_tasks (
        id, tenant_id, instance_id, instance_node_id, urutan, assigned_user_id,
        status, comment, completed_at, lock_version, created_at, updated_at
    )
    SELECT s.pr_t_unit, v_instansi, s.pr_wf_id, s.pr_n_unit, 1, v_siti,
           'COMPLETED', 'Disetujui. Kebutuhan unit sudah sesuai.', s.t_unit, 1, s.dibuat + interval '1 day', s.t_unit
      FROM _s427 s
    UNION ALL
    SELECT s.pr_t_div, v_instansi, s.pr_wf_id, s.pr_n_div, 2, v_budi,
           'COMPLETED', 'Disetujui. Lanjut proses pengadaan.', s.t_div, 1, s.t_unit, s.t_div
      FROM _s427 s
    UNION ALL
    SELECT s.pr_t_dir, v_instansi, s.pr_wf_id, s.pr_n_dir, 3, v_dewi,
           'COMPLETED', 'Disetujui. Nilai di atas ambang, pengadaan dapat dilanjutkan.',
           s.t_dir, 1, s.t_div, s.t_dir
      FROM _s427 s
     WHERE s.butuh_direktur AND v_pr_dir IS NOT NULL;

    INSERT INTO workflow_decisions (id, tenant_id, task_id, decision, actor_id, comment, decided_at)
    SELECT gen_random_uuid(), v_instansi, s.pr_t_unit, 'APPROVE', v_siti,
           'Disetujui. Kebutuhan unit sudah sesuai.', s.t_unit
      FROM _s427 s
    UNION ALL
    SELECT gen_random_uuid(), v_instansi, s.pr_t_div, 'APPROVE', v_budi,
           'Disetujui. Lanjut proses pengadaan.', s.t_div
      FROM _s427 s
    UNION ALL
    SELECT gen_random_uuid(), v_instansi, s.pr_t_dir, 'APPROVE', v_dewi,
           'Disetujui. Nilai di atas ambang, pengadaan dapat dilanjutkan.', s.t_dir
      FROM _s427 s
     WHERE s.butuh_direktur AND v_pr_dir IS NOT NULL;

    INSERT INTO audit_log (
        tenant_id, audit_log_tipe_entitas, audit_log_id_entitas,
        audit_log_aksi, audit_log_aktor_user_id, audit_log_waktu
    )
    SELECT v_instansi, 'request', s.request_id, a.aksi,
           CASE a.aksi
               WHEN 'insert' THEN v_tono
               WHEN 'submit' THEN v_tono
               ELSE s.pr_approver
           END,
           CASE a.aksi
               WHEN 'insert' THEN s.dibuat
               WHEN 'submit' THEN s.dibuat + interval '1 day'
               ELSE s.t_pr_selesai
           END
      FROM _s427 s
     CROSS JOIN (VALUES ('insert'), ('submit'), ('approve')) AS a(aksi);

    -- ══════════════════════════════════════════════════════════
    -- B. Paket pengadaan published (dibentuk ani, direview hari)
    -- ══════════════════════════════════════════════════════════
    INSERT INTO paket (
        paket_id, tenant_id, paket_kode, metode_id, evaluasi_metode_id, paket_pic_user_id,
        paket_judul, paket_deskripsi, paket_hps, paket_pagu, paket_tkdn, paket_status,
        organisasi_id, unit_id, tahun_anggaran, jenis_pengadaan_id, kategori, jenis_kontrak,
        lokasi, sumber_anggaran, kode_anggaran, paket_pola, paket_prioritas, paket_tender_ke,
        paket_struktur_lingkup, created_by, updated_by, approved_by, created_at, updated_at
    )
    SELECT s.paket_id, v_instansi, s.paket_kode, m.metode_id, m.evaluasi_metode_id, v_ani,
           s.judul, s.uraian, s.subtotal, round(s.subtotal * 1.05, 2), NULLIF(s.tkdn, 0), 'published',
           v_org, v_org_kode, v_tahun,
           CASE WHEN s.jenis_kode = 'jasa' THEN v_jenis_jasa ELSE v_jenis_barang END,
           CASE WHEN s.jenis_kode = 'jasa' THEN 'Jasa' ELSE 'Barang' END,
           'harga-satuan', 'Kantor Pusat', 'RKAT ' || v_tahun_txt || ' - Operasional',
           'RKAT-' || v_tahun_txt || '-' || lpad((420 + s.idx)::text, 4, '0'),
           'pr_langsung',
           CASE WHEN s.prioritas = 'Mendesak' THEN 'Tinggi' ELSE 'Sedang' END,
           1, 'satu',
           v_ani, v_hari, v_hari, s.t_paket, s.t_publish
      FROM _s427 s
      JOIN md_metode m ON m.metode_kode = s.metode_kode AND m.tenant_id = v_instansi;

    INSERT INTO paket_detail (
        paket_id, tenant_id, paket_tanggal_mulai, paket_tanggal_selesai,
        paket_tanggal_publish, paket_kbli, created_by, updated_by, approved_by
    )
    SELECT paket_id, v_instansi, t_publish, t_publish + interval '60 days',
           t_publish, ARRAY['62011'], v_ani, v_hari, v_hari
      FROM _s427;

    INSERT INTO paket_item (
        paket_item_id, tenant_id, paket_id, nama, spesifikasi,
        qty, satuan, harga_satuan, subtotal, urutan, created_by, updated_by
    )
    SELECT paket_item_id, v_instansi, paket_id, item_nama, spek,
           qty, satuan, harga, subtotal, 1, v_ani, v_ani
      FROM _s427;

    INSERT INTO paket_item_source (
        tenant_id, paket_item_id, request_lingkup_item_id, qty_alokasi, nilai_alokasi, created_by
    )
    SELECT v_instansi, paket_item_id, item_id, qty, subtotal, v_ani
      FROM _s427;

    INSERT INTO paket_tahap (
        paket_tahap_id, tenant_id, paket_id, tahap_id, paket_tahap_urutan,
        paket_tahap_status, paket_tahap_mulai, paket_tahap_selesai,
        paket_tahap_wajib, created_by, updated_by
    )
    SELECT gen_random_uuid(), v_instansi, s.paket_id, mt.tahap_id, mt.metode_tahap_urutan,
           'pending',
           (s.t_publish::date + ((mt.metode_tahap_urutan - 1) * 5))::timestamp,
           (s.t_publish::date + (mt.metode_tahap_urutan * 5) - 1)::timestamp,
           mt.metode_tahap_wajib, v_ani, v_ani
      FROM _s427 s
      JOIN md_metode m ON m.metode_kode = s.metode_kode AND m.tenant_id = v_instansi
      JOIN md_metode_tahap mt
        ON mt.metode_id = m.metode_id AND mt.tenant_id = v_instansi AND mt.metode_tahap_default;

    -- Tahap pengumuman wajib ada (pengadaan-langsung tidak punya default)
    INSERT INTO paket_tahap (
        paket_tahap_id, tenant_id, paket_id, tahap_id, paket_tahap_urutan,
        paket_tahap_status, paket_tahap_mulai, paket_tahap_selesai,
        paket_tahap_wajib, created_by, updated_by
    )
    SELECT gen_random_uuid(), v_instansi, s.paket_id, t.tahap_id,
           COALESCE((SELECT max(pt.paket_tahap_urutan) FROM paket_tahap pt WHERE pt.paket_id = s.paket_id), 0) + 1,
           'ongoing', s.t_publish, s.t_publish + interval '21 days',
           true, v_ani, v_ani
      FROM _s427 s
      JOIN md_tahap t ON t.tahap_kode = 'pengumuman'
     WHERE NOT EXISTS (
        SELECT 1 FROM paket_tahap pt
        JOIN md_tahap t2 ON t2.tahap_id = pt.tahap_id
         WHERE pt.paket_id = s.paket_id AND t2.tahap_kode = 'pengumuman'
     );

    INSERT INTO paket_pengumuman (
        paket_pengumuman_id, tenant_id, paket_id, paket_tahap_id,
        pengumuman_nomor, pengumuman_judul, pengumuman_uraian,
        pengumuman_mulai, pengumuman_batas_akhir,
        pengumuman_kontak_nama, pengumuman_kontak_email, pengumuman_kontak_telp,
        pengumuman_status, pengumuman_revisi,
        pengumuman_diterbitkan_pada, pengumuman_diterbitkan_oleh,
        created_by, updated_by, created_at, updated_at
    )
    SELECT format('a4270030-0001-4000-8000-%s', lpad(s.idx::text, 12, '0'))::uuid,
           v_instansi, s.paket_id, pt.paket_tahap_id,
           'PENG-' || v_tahun_txt || '-' || lpad((420 + s.idx)::text, 4, '0'),
           'Pengumuman ' || s.judul,
           'Panitia mengundang penyedia yang memenuhi syarat untuk mengikuti ' || lower(s.judul)
               || '. Penawaran disampaikan melalui portal sesuai jadwal tahapan.',
           now() - interval '3 days', now() + interval '21 days',
           'Panitia Pengadaan', 'pengadaan@grahatama.test', '021-555-0100',
           'diterbitkan', 0, s.t_publish, v_hari,
           v_ani, v_hari, s.t_publish, s.t_publish
      FROM _s427 s
      JOIN paket_tahap pt ON pt.paket_id = s.paket_id
      JOIN md_tahap t ON t.tahap_id = pt.tahap_id AND t.tahap_kode = 'pengumuman';

    UPDATE paket_tahap pt
       SET paket_tahap_status = 'ongoing',
           updated_by = v_hari,
           updated_at = now()
      FROM _s427 s, md_tahap t
     WHERE pt.paket_id = s.paket_id
       AND pt.tahap_id = t.tahap_id
       AND t.tahap_kode = 'pengumuman';

    INSERT INTO paket_persyaratan (tenant_id, paket_id, nama, wajib, dipilih, urutan, created_by)
    SELECT v_instansi, s.paket_id, p.nama, true, true, p.urutan, v_ani
      FROM _s427 s
     CROSS JOIN (VALUES (1, 'NIB / Izin Usaha'), (2, 'NPWP'), (3, 'Surat Penawaran')) AS p(urutan, nama);

    INSERT INTO paket_dokumen (
        tenant_id, paket_id, paket_dokumen_jenis, paket_dokumen_nama, paket_dokumen_nomor,
        paket_dokumen_tanggal, paket_dokumen_url, paket_dokumen_rahasia, paket_dokumen_akses,
        created_by, updated_by
    )
    SELECT v_instansi, s.paket_id, d.jenis, d.nama, d.kode || '-' || s.paket_kode,
           s.t_paket::date, '/storage/seed/lorem-ipsum.pdf',
           (d.jenis = 'hps'), d.akses, v_ani, v_ani
      FROM _s427 s
     CROSS JOIN (VALUES
        ('tor_kak', 'KAK / Spesifikasi Teknis', 'KAK', 'publish'),
        ('hps', 'Harga Perkiraan Sendiri', 'HPS', 'internal')
     ) AS d(jenis, nama, kode, akses);

    INSERT INTO paket_tim (tenant_id, paket_id, user_id, peran, created_by)
    SELECT v_instansi, s.paket_id, u.user_id, 'pengadaan', v_ani
      FROM _s427 s
     CROSS JOIN (SELECT DISTINCT x AS user_id FROM unnest(ARRAY[v_ani, v_hari]) x) u;

    INSERT INTO paket_vendor (tenant_id, paket_id, vendor_id, created_by)
    SELECT v_instansi, s.paket_id, v.vendor_id, v_ani
      FROM _s427 s
      CROSS JOIN LATERAL unnest(v_vend) WITH ORDINALITY AS v(vendor_id, ord)
     WHERE s.vendor_n > 0 AND v.ord <= s.vendor_n;

    INSERT INTO paket_status_history (tenant_id, paket_id, status_dari, status_ke, user_id, catatan, created_at)
    SELECT v_instansi, s.paket_id, h.dari, h.ke,
           CASE WHEN h.ke = 'published' THEN v_hari ELSE v_ani END,
           h.catatan,
           CASE h.ke
               WHEN 'draft' THEN s.t_paket
               WHEN 'pending' THEN s.t_submit_paket
               ELSE s.t_publish
           END
      FROM _s427 s
     CROSS JOIN (VALUES
        (NULL, 'draft', 'Dibentuk dari Purchase Request yang sudah disetujui'),
        ('draft', 'pending', 'Diajukan untuk review Kepala Divisi Pengadaan'),
        ('pending', 'published', 'Direview dan diumumkan')
     ) AS h(dari, ke, catatan);

    -- ── Workflow review paket selesai ──
    INSERT INTO workflow_instances (
        id, tenant_id, definition_id, version_id, workflow_key, module_key,
        entity_type, entity_id, status, outcome, started_by, started_at, completed_at,
        context_snapshot_json, lock_version, idempotency_key, correlation_id,
        created_at, updated_at
    )
    SELECT s.pkt_wf_id, v_instansi, v_pkt_def, v_pkt_ver,
           'PROCUREMENT_REQUEST_APPROVAL', 'PROCUREMENT',
           'PROCUREMENT_REQUEST', s.paket_id::text,
           'COMPLETED', 'APPROVED', v_ani, s.t_submit_paket, s.t_publish,
           jsonb_build_object(
               'amount', s.subtotal,
               'requester_id', v_ani,
               'origin_unit_id', v_org,
               'paket_id', s.paket_id,
               'paket_kode', s.paket_kode
           ),
           1, 'procurement_request:' || s.paket_id::text || ':submit',
           'procurement_request-' || s.paket_id::text,
           s.t_submit_paket, s.t_publish
      FROM _s427 s;

    INSERT INTO workflow_instance_nodes (
        id, instance_id, tenant_id, definition_node_id, node_key, node_type, label,
        source, status, started_at, ended_at, created_by, created_at
    )
    SELECT s.pkt_n_head, s.pkt_wf_id, v_instansi, v_pkt_head, 'REVIEW_HEAD', 'APPROVAL',
           'Review Kepala Divisi Pengadaan', 'DEFINITION', 'DONE',
           s.t_submit_paket, s.t_publish, v_ani, s.t_submit_paket
      FROM _s427 s;

    INSERT INTO workflow_tasks (
        id, tenant_id, instance_id, instance_node_id, urutan, assigned_user_id,
        status, comment, completed_at, lock_version, created_at, updated_at
    )
    SELECT s.pkt_t_head, v_instansi, s.pkt_wf_id, s.pkt_n_head, 1, v_hari,
           'COMPLETED', 'Review selesai. Paket dapat diumumkan.', s.t_publish,
           1, s.t_submit_paket, s.t_publish
      FROM _s427 s;

    INSERT INTO workflow_decisions (id, tenant_id, task_id, decision, actor_id, comment, decided_at)
    SELECT gen_random_uuid(), v_instansi, s.pkt_t_head, 'APPROVE', v_hari,
           'Review selesai. Paket dapat diumumkan.', s.t_publish
      FROM _s427 s;

    INSERT INTO audit_log (
        tenant_id, audit_log_tipe_entitas, audit_log_id_entitas,
        audit_log_aksi, audit_log_aktor_user_id, audit_log_waktu
    )
    SELECT v_instansi, 'proc_req', s.paket_id, a.aksi,
           CASE WHEN a.aksi = 'publish' THEN v_hari ELSE v_ani END,
           CASE a.aksi
               WHEN 'insert' THEN s.t_paket
               WHEN 'submit' THEN s.t_submit_paket
               ELSE s.t_publish
           END
      FROM _s427 s
     CROSS JOIN (VALUES ('insert'), ('submit'), ('publish')) AS a(aksi);

    SELECT count(*) INTO v_n FROM paket WHERE paket_id IN (SELECT paket_id FROM _s427);
    RAISE NOTICE '427: seed selesai — % paket published, 10 PR konseptor tono (schema %).', v_n, v_schema;
END $$;
