-- =============================================================================
-- 351 — Sinkronisasi hak modul + action untuk grup bisnis eProcurement
--
-- Grup yang diatur (9): unit-pemohon, approver, tim-pengadaan, keu, kepatuhan,
--   legal, penilai-vendor, vendor, executive
-- TIDAK menyentuh: developer, admin-sistem
--
-- Strategi REPLACE per grup di atas:
--   1) hapus grant modul/action yang tidak ada di matriks
--   2) insert grant modul + SEMUA fw_actions modul tersebut
-- Modul yang tidak ada di fw_modules dilewati (aman).
--
-- Acuan: Tech Spec §7 + docs/modules/rbac-eproc/SPEC.md + modul runtime aktual
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
--   ./script/run-pg-sql.sh docs/database/script/351_sync_rbac_modules_per_business_group.sql
-- Setelah sukses: login ulang / refresh boot.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mod_del int := 0;
    v_act_del int := 0;
    v_mod_ins int := 0;
    v_act_ins int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format('DROP TABLE IF EXISTS %I._tmp_rbac_matrix', v_schema);
    EXECUTE format(
        $sql$
        CREATE TABLE %1$I._tmp_rbac_matrix (
            group_id text NOT NULL,
            module_id text NOT NULL,
            PRIMARY KEY (group_id, module_id)
        )
        $sql$,
        v_schema
    );

    -- ── Matriks group → module ──
    -- Shared baseline: presentation, inbox, berita-view, fw-my-profile, fw-notifikasi
    EXECUTE format(
        $sql$
        INSERT INTO %1$I._tmp_rbac_matrix (group_id, module_id) VALUES
        -- unit-pemohon: rencana / PR / prakondisi / usulan vendor
        ('unit-pemohon', 'presentation'),
        ('unit-pemohon', 'inbox'),
        ('unit-pemohon', 'berita-view'),
        ('unit-pemohon', 'fw-my-profile'),
        ('unit-pemohon', 'fw-notifikasi'),
        ('unit-pemohon', 'dashboard-permintaan'),
        ('unit-pemohon', 'plan'),
        ('unit-pemohon', 'plan-edit'),
        ('unit-pemohon', 'plan-rkap'),
        ('unit-pemohon', 'request'),
        ('unit-pemohon', 'request-edit'),
        ('unit-pemohon', 'request-view'),
        ('unit-pemohon', 'prakondisi'),
        ('unit-pemohon', 'vendor-usulan'),
        ('unit-pemohon', 'vendor-usulan-edit'),
        ('unit-pemohon', 'inventory'),

        -- approver: approval plan/PR/prakondisi (+ baca terkait)
        ('approver', 'presentation'),
        ('approver', 'inbox'),
        ('approver', 'berita-view'),
        ('approver', 'fw-my-profile'),
        ('approver', 'fw-notifikasi'),
        ('approver', 'dashboard-permintaan'),
        ('approver', 'plan'),
        ('approver', 'plan-approval'),
        ('approver', 'plan-rkap'),
        ('approver', 'request'),
        ('approver', 'request-approval'),
        ('approver', 'request-view'),
        ('approver', 'request-inbox'),
        ('approver', 'request-summary'),
        ('approver', 'prakondisi'),
        ('approver', 'procurement-request'),
        ('approver', 'procurement-request-approval'),
        ('approver', 'procurement-paket-view'),
        ('approver', 'vendor-approval'),
        ('approver', 'penetapan'),
        ('approver', 'evaluasi'),

        -- tim-pengadaan: operasional paket → kontrak + stage
        ('tim-pengadaan', 'presentation'),
        ('tim-pengadaan', 'inbox'),
        ('tim-pengadaan', 'berita-view'),
        ('tim-pengadaan', 'berita'),
        ('tim-pengadaan', 'berita-entry'),
        ('tim-pengadaan', 'fw-my-profile'),
        ('tim-pengadaan', 'fw-notifikasi'),
        ('tim-pengadaan', 'helpdesk'),
        ('tim-pengadaan', 'helpdesk-view'),
        ('tim-pengadaan', 'dashboard-permintaan'),
        ('tim-pengadaan', 'dashboard-procurement'),
        ('tim-pengadaan', 'dashboard-harga'),
        ('tim-pengadaan', 'dashboard-kinerja-vendor'),
        ('tim-pengadaan', 'dashboard-vendor'),
        ('tim-pengadaan', 'dashboard-eksekutif'),
        ('tim-pengadaan', 'contract-dashboard'),
        ('tim-pengadaan', 'plan-rkap'),
        ('tim-pengadaan', 'prakondisi'),
        ('tim-pengadaan', 'request'),
        ('tim-pengadaan', 'request-edit'),
        ('tim-pengadaan', 'request-view'),
        ('tim-pengadaan', 'request-inbox'),
        ('tim-pengadaan', 'request-summary'),
        ('tim-pengadaan', 'request-monitoring'),
        ('tim-pengadaan', 'procurement-request'),
        ('tim-pengadaan', 'procurement-paket-edit'),
        ('tim-pengadaan', 'procurement-paket-view'),
        ('tim-pengadaan', 'procurement-process'),
        ('tim-pengadaan', 'paket'),
        ('tim-pengadaan', 'paket-edit'),
        ('tim-pengadaan', 'paket-kalender'),
        ('tim-pengadaan', 'paket-pengadaan-langsung'),
        ('tim-pengadaan', 'paket-penunjukan'),
        ('tim-pengadaan', 'paket-tender'),
        ('tim-pengadaan', 'paket-tender-terbatas'),
        ('tim-pengadaan', 'tender'),
        ('tim-pengadaan', 'evaluasi'),
        ('tim-pengadaan', 'penetapan'),
        ('tim-pengadaan', 'laporan'),
        ('tim-pengadaan', 'vendor'),
        ('tim-pengadaan', 'vendor-edit'),
        ('tim-pengadaan', 'vendor-user'),
        ('tim-pengadaan', 'vendor-blacklist'),
        ('tim-pengadaan', 'vendor-usulan'),
        ('tim-pengadaan', 'vendor-usulan-edit'),
        ('tim-pengadaan', 'stage-aanwijzing'),
        ('tim-pengadaan', 'stage-aanwijzing-ba'),
        ('tim-pengadaan', 'stage-aanwijzing-edit'),
        ('tim-pengadaan', 'stage-aanwijzing-process'),
        ('tim-pengadaan', 'stage-aanwijzing-view'),
        ('tim-pengadaan', 'stage-beauty-contest'),
        ('tim-pengadaan', 'stage-beauty-contest-ba'),
        ('tim-pengadaan', 'stage-beauty-contest-edit'),
        ('tim-pengadaan', 'stage-beauty-contest-process'),
        ('tim-pengadaan', 'stage-beauty-contest-view'),
        ('tim-pengadaan', 'stage-bidding'),
        ('tim-pengadaan', 'stage-bidding-edit'),
        ('tim-pengadaan', 'stage-evaluasi'),
        ('tim-pengadaan', 'stage-kualifikasi'),
        ('tim-pengadaan', 'stage-masa-sanggah'),
        ('tim-pengadaan', 'stage-negosiasi'),
        ('tim-pengadaan', 'stage-pengumuman'),
        ('tim-pengadaan', 'stage-pengumuman-edit'),
        ('tim-pengadaan', 'stage-pengumuman-email'),
        ('tim-pengadaan', 'stage-reverse-auction'),
        ('tim-pengadaan', 'contract'),
        ('tim-pengadaan', 'contract-view'),
        ('tim-pengadaan', 'contract-edit'),
        ('tim-pengadaan', 'contract-closure'),
        ('tim-pengadaan', 'contract-bast'),
        ('tim-pengadaan', 'contract-bast-view'),
        ('tim-pengadaan', 'contract-payment'),
        ('tim-pengadaan', 'contract-progress'),
        ('tim-pengadaan', 'contract-warranty'),
        ('tim-pengadaan', 'contract-vendor-eval'),
        ('tim-pengadaan', 'contract-vendor-eval-edit'),

        -- keu: PR + pembayaran / garansi kontrak + RKAP
        ('keu', 'presentation'),
        ('keu', 'inbox'),
        ('keu', 'berita-view'),
        ('keu', 'fw-my-profile'),
        ('keu', 'fw-notifikasi'),
        ('keu', 'plan-rkap'),
        ('keu', 'request'),
        ('keu', 'request-edit'),
        ('keu', 'request-view'),
        ('keu', 'contract'),
        ('keu', 'contract-view'),
        ('keu', 'contract-payment'),
        ('keu', 'contract-warranty'),

        -- kepatuhan: PR + vendor / blacklist / approval vendor
        ('kepatuhan', 'presentation'),
        ('kepatuhan', 'inbox'),
        ('kepatuhan', 'berita-view'),
        ('kepatuhan', 'fw-my-profile'),
        ('kepatuhan', 'fw-notifikasi'),
        ('kepatuhan', 'request'),
        ('kepatuhan', 'request-edit'),
        ('kepatuhan', 'request-view'),
        ('kepatuhan', 'vendor'),
        ('kepatuhan', 'vendor-blacklist'),
        ('kepatuhan', 'vendor-approval'),

        -- legal: handoff / penutupan kontrak + baca paket
        ('legal', 'presentation'),
        ('legal', 'inbox'),
        ('legal', 'berita-view'),
        ('legal', 'fw-my-profile'),
        ('legal', 'fw-notifikasi'),
        ('legal', 'paket'),
        ('legal', 'procurement-paket-view'),
        ('legal', 'contract'),
        ('legal', 'contract-view'),
        ('legal', 'contract-edit'),
        ('legal', 'contract-closure'),

        -- penilai-vendor: evaluasi kinerja
        ('penilai-vendor', 'presentation'),
        ('penilai-vendor', 'inbox'),
        ('penilai-vendor', 'berita-view'),
        ('penilai-vendor', 'fw-my-profile'),
        ('penilai-vendor', 'fw-notifikasi'),
        ('penilai-vendor', 'dashboard-kinerja-vendor'),
        ('penilai-vendor', 'contract-vendor-eval'),
        ('penilai-vendor', 'contract-vendor-eval-edit'),

        -- vendor: portal penyedia (own-data)
        ('vendor', 'presentation'),
        ('vendor', 'inbox'),
        ('vendor', 'berita'),
        ('vendor', 'berita-view'),
        ('vendor', 'fw-my-profile'),
        ('vendor', 'fw-notifikasi'),
        ('vendor', 'vendor-dashboard'),
        ('vendor', 'vendor-profile'),
        ('vendor', 'vendor-profile-edit'),
        ('vendor', 'paket-saya'),
        ('vendor', 'paket-saya-view'),
        ('vendor', 'paket-pekerjaan'),
        ('vendor', 'paket-pekerjaan-edit'),
        ('vendor', 'paket-pekerjaan-view'),
        ('vendor', 'procurement-process-vendor'),
        ('vendor', 'vendor-bidding-edit'),
        ('vendor', 'helpdesk-vendor'),
        ('vendor', 'helpdesk-view'),
        ('vendor', 'helpdesk-edit'),

        -- executive: dashboard + laporan + baca ringkas
        ('executive', 'presentation'),
        ('executive', 'inbox'),
        ('executive', 'berita-view'),
        ('executive', 'fw-my-profile'),
        ('executive', 'fw-notifikasi'),
        ('executive', 'dashboard-eksekutif'),
        ('executive', 'dashboard-procurement'),
        ('executive', 'dashboard-harga'),
        ('executive', 'dashboard-kinerja-vendor'),
        ('executive', 'dashboard-vendor'),
        ('executive', 'contract-dashboard'),
        ('executive', 'laporan'),
        ('executive', 'plan-rkap'),
        ('executive', 'request-monitoring'),
        ('executive', 'request-summary'),
        ('executive', 'request-inbox'),
        ('executive', 'procurement-request'),
        ('executive', 'procurement-paket-view'),
        ('executive', 'paket'),
        ('executive', 'paket-kalender'),
        ('executive', 'paket-pengadaan-langsung'),
        ('executive', 'paket-penunjukan'),
        ('executive', 'paket-tender'),
        ('executive', 'paket-tender-terbatas'),
        ('executive', 'tender'),
        ('executive', 'evaluasi'),
        ('executive', 'penetapan'),
        ('executive', 'stage-evaluasi'),
        ('executive', 'stage-negosiasi'),
        ('executive', 'stage-reverse-auction'),
        ('executive', 'vendor'),
        ('executive', 'vendor-blacklist'),
        ('executive', 'contract'),
        ('executive', 'contract-view'),
        ('executive', 'contract-bast'),
        ('executive', 'contract-bast-view'),
        ('executive', 'contract-closure'),
        ('executive', 'contract-warranty'),
        ('executive', 'contract-vendor-eval')
        $sql$,
        v_schema
    );

    -- Buang baris matriks yang modulnya belum terdaftar
    EXECUTE format(
        $sql$
        DELETE FROM %1$I._tmp_rbac_matrix t
        WHERE NOT EXISTS (SELECT 1 FROM %1$I.fw_modules m WHERE m.module_id = t.module_id)
        $sql$,
        v_schema
    );

    -- ── Hapus grant di luar matriks (hanya 9 grup) ──
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_group_has_actions a
        WHERE a.group_id IN (
            'unit-pemohon', 'approver', 'tim-pengadaan', 'keu', 'kepatuhan',
            'legal', 'penilai-vendor', 'vendor', 'executive'
        )
          AND NOT EXISTS (
              SELECT 1 FROM %1$I._tmp_rbac_matrix t
              WHERE t.group_id = a.group_id AND t.module_id = a.module_id
          )
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_act_del = ROW_COUNT;

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_group_has_modules m
        WHERE m.group_id IN (
            'unit-pemohon', 'approver', 'tim-pengadaan', 'keu', 'kepatuhan',
            'legal', 'penilai-vendor', 'vendor', 'executive'
        )
          AND NOT EXISTS (
              SELECT 1 FROM %1$I._tmp_rbac_matrix t
              WHERE t.group_id = m.group_id AND t.module_id = m.module_id
          )
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_mod_del = ROW_COUNT;

    -- ── Insert modul ──
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT t.group_id, t.module_id, NOW(), NOW()
        FROM %1$I._tmp_rbac_matrix t
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups g WHERE g.group_id = t.group_id)
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_mod_ins = ROW_COUNT;

    -- ── Insert SEMUA action modul di matriks ──
    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT t.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I._tmp_rbac_matrix t
        JOIN %1$I.fw_actions a ON a.module_id = t.module_id
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups g WHERE g.group_id = t.group_id)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_act_ins = ROW_COUNT;

    EXECUTE format('DROP TABLE IF EXISTS %I._tmp_rbac_matrix', v_schema);

    RAISE NOTICE '351: schema % — modul hapus %, action hapus %, modul tambah %, action tambah %.',
        v_schema, v_mod_del, v_act_del, v_mod_ins, v_act_ins;
END $$;
