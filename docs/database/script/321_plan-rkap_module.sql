-- =============================================================================
-- 321 — Modul plan-rkap: cermin rencana anggaran + data contoh + RBAC
--
-- Target PostgreSQL:
--   host     : 127.0.0.1
--   database : integra_app
--   schema   : DB_PG_SCHEMA=eproc (apps/api/.env)
--
-- Isi:
--   • Tabel plan_rkap (pos CAPEX/OPEX dari sistem penganggaran; tanpa input UI)
--   • Registrasi fw_modules / fw_actions / fw_group_has_* (menu Planning)
--   • 14 baris contoh per tenant yang sudah ada (seolah disinkronkan dari E-RKAP)
--
-- Idempoten: CREATE IF NOT EXISTS, constraint bila belum ada,
--   ON CONFLICT DO NOTHING / DO UPDATE.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit terpisah.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/321_plan-rkap_module.sql
-- Setelah sukses: login ulang agar menu dan izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc' -- v_schema_default; samakan dengan DB_PG_SCHEMA
    );
    v_rel oid;
    v_gid text;
    v_admin text;
    v_n int := 0;
    v_tenant int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL
       OR to_regclass(format('%I.fw_actions', v_schema)) IS NULL
       OR to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel framework pada schema % belum tersedia.', v_schema;
    END IF;

    -- ── Tabel cermin rencana anggaran ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.plan_rkap (
            plan_rkap_id                 UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                    UUID NOT NULL,
            plan_rkap_tahun              INTEGER NOT NULL,
            plan_rkap_kode               VARCHAR(64) NOT NULL,
            plan_rkap_nama               VARCHAR(255) NOT NULL,
            plan_rkap_uraian             TEXT NULL,
            plan_rkap_unit               VARCHAR(160) NOT NULL,
            plan_rkap_kategori           VARCHAR(16) NOT NULL,
            plan_rkap_akun               VARCHAR(32) NULL,
            plan_rkap_pagu               NUMERIC(18, 2) NOT NULL DEFAULT 0,
            plan_rkap_realisasi          NUMERIC(18, 2) NOT NULL DEFAULT 0,
            plan_rkap_saldo              NUMERIC(18, 2) NOT NULL DEFAULT 0,
            plan_rkap_status             VARCHAR(16) NOT NULL DEFAULT 'aktif',
            plan_rkap_sumber             VARCHAR(64) NOT NULL DEFAULT 'E-RKAP',
            plan_rkap_sumber_id          VARCHAR(64) NOT NULL,
            plan_rkap_disinkronkan_pada  TIMESTAMPTZ NULL,
            created_by                   VARCHAR(50) NULL,
            updated_by                   VARCHAR(50) NULL,
            created_at                   TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                   TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    v_rel := to_regclass(format('%I.plan_rkap', v_schema));

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_plan_rkap' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan_rkap ADD CONSTRAINT pk_plan_rkap PRIMARY KEY (plan_rkap_id)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_plan_rkap_sumber' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan_rkap ADD CONSTRAINT uq_plan_rkap_sumber UNIQUE (tenant_id, plan_rkap_sumber, plan_rkap_sumber_id)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_plan_rkap_kategori' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan_rkap ADD CONSTRAINT ck_plan_rkap_kategori CHECK (plan_rkap_kategori IN (''capex'', ''opex''))',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_plan_rkap_status' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan_rkap ADD CONSTRAINT ck_plan_rkap_status CHECK (plan_rkap_status IN (''aktif'', ''ditutup''))',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_plan_rkap_nilai' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan_rkap ADD CONSTRAINT ck_plan_rkap_nilai CHECK (plan_rkap_pagu >= 0 AND plan_rkap_realisasi >= 0)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_plan_rkap_created_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan_rkap ADD CONSTRAINT fk_plan_rkap_created_by FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_plan_rkap_updated_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan_rkap ADD CONSTRAINT fk_plan_rkap_updated_by FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_plan_rkap_tenant_tahun ON %I.plan_rkap (tenant_id, plan_rkap_tahun)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_plan_rkap_tenant_unit ON %I.plan_rkap (tenant_id, plan_rkap_unit)',
        v_schema
    );

    EXECUTE format($sql$ COMMENT ON TABLE %I.plan_rkap IS %L $sql$, v_schema,
        'Cermin pos rencana anggaran (RKAP) dari sistem penganggaran. Tidak diisi dari layar e-procurement.');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.plan_rkap.plan_rkap_sumber_id IS %L $sql$, v_schema,
        'Kunci baris di sistem sumber; dipakai upsert saat sinkronisasi.');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.plan_rkap.plan_rkap_disinkronkan_pada IS %L $sql$, v_schema,
        'Waktu terakhir baris ini diterima dari sistem penganggaran.');

    -- ── fw_modules ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'plan-rkap',
            'PlanRkap',
            'Rencana Anggaran (RKAP)',
            'Daftar rencana anggaran dari sistem penganggaran. Data hanya ditampilkan.',
            '008;Planning;ti ti-calendar/',
            'ti ti-calculator',
            1,
            1,
            'tabpanel',
            11,
            NULL,
            NOW(),
            NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = EXCLUDED.active,
            onmenu = EXCLUDED.onmenu,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── fw_actions (baca saja) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (
            module_id, action_id, "option", action, description, log, created_at, updated_at
        )
        VALUES
            ('plan-rkap', 'data_list', 'data', 'list', 'Akses daftar rencana anggaran (hanya baca)', 0, NOW(), NOW()),
            ('plan-rkap', 'rkap_list', 'rkap', 'list', 'Daftar pos rencana anggaran (filter, urut, ringkasan)', 0, NOW(), NOW()),
            ('plan-rkap', 'rkap_sync', 'rkap', 'sync', 'Sinkronkan pos anggaran dari sistem penganggaran', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'unit-pemohon',
        'approver',
        'tim-pengadaan',
        'keu',
        'executive',
        'admin-sistem'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'plan-rkap', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (
                group_id, module_id, action_id, created_at, updated_at
            )
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'plan-rkap'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    -- ── Data contoh (satu set per tenant yang sudah ada) ──
    CREATE TEMP TABLE _rkap_tenant (tenant_id uuid PRIMARY KEY) ON COMMIT DROP;

    IF to_regclass(format('%I.tenant_config', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'INSERT INTO _rkap_tenant SELECT DISTINCT tenant_id FROM %I.tenant_config ON CONFLICT DO NOTHING',
            v_schema
        );
    END IF;
    IF to_regclass(format('%I.plan', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'INSERT INTO _rkap_tenant SELECT DISTINCT tenant_id FROM %I.plan WHERE tenant_id IS NOT NULL ON CONFLICT DO NOTHING',
            v_schema
        );
    END IF;
    IF to_regclass(format('%I.md_metode', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'INSERT INTO _rkap_tenant SELECT DISTINCT tenant_id FROM %I.md_metode WHERE tenant_id IS NOT NULL ON CONFLICT DO NOTHING',
            v_schema
        );
    END IF;

    SELECT count(*) INTO v_tenant FROM _rkap_tenant;

    IF v_tenant = 0 THEN
        RAISE NOTICE '321: modul plan-rkap terdaftar di schema %. Data contoh dilewati karena belum ada tenant.', v_schema;
        RETURN;
    END IF;

    EXECUTE format('SELECT user_id FROM %I.fw_users WHERE username = %L LIMIT 1', v_schema, 'admin')
        INTO v_admin;

    EXECUTE format(
        $sql$
        INSERT INTO %I.plan_rkap (
            plan_rkap_id, tenant_id, plan_rkap_tahun, plan_rkap_kode, plan_rkap_nama, plan_rkap_uraian,
            plan_rkap_unit, plan_rkap_kategori, plan_rkap_akun,
            plan_rkap_pagu, plan_rkap_realisasi, plan_rkap_saldo, plan_rkap_status,
            plan_rkap_sumber, plan_rkap_sumber_id, plan_rkap_disinkronkan_pada,
            created_by, updated_by, created_at, updated_at
        )
        SELECT
            gen_random_uuid(),
            t.tenant_id,
            s.tahun,
            s.kode,
            s.nama,
            s.uraian,
            s.unit,
            s.kategori,
            s.akun,
            s.pagu,
            s.realisasi,
            s.pagu - s.realisasi,
            s.status,
            'E-RKAP',
            s.sumber_id,
            timestamptz '2026-10-20 08:00:00+07',
            %L,
            %L,
            NOW(),
            NOW()
        FROM _rkap_tenant t
        CROSS JOIN (
            VALUES
                (2026, 'RKAP-2026-CAP-001', 'ERKAP-2026-CAP-001',
                 'Pembangunan Gedung Arsip',
                 'Pembangunan gedung arsip kantor pusat, termasuk rak dan sistem penyimpanan.',
                 'Direktorat Umum', 'capex', '531010', 4500000000::numeric, 900000000::numeric, 'aktif'),
                (2026, 'RKAP-2026-CAP-002', 'ERKAP-2026-CAP-002',
                 'Pengadaan Server dan Penyimpanan Pusat Data',
                 'Penggantian server dan kapasitas penyimpanan pusat data.',
                 'Direktorat Teknologi Informasi', 'capex', '522030', 2800000000::numeric, 350000000::numeric, 'aktif'),
                (2026, 'RKAP-2026-CAP-003', 'ERKAP-2026-CAP-003',
                 'Pengadaan Kendaraan Operasional',
                 'Pengadaan kendaraan dinas untuk operasional kantor pusat.',
                 'Direktorat Umum', 'capex', '522050', 1600000000::numeric, 0::numeric, 'aktif'),
                (2026, 'RKAP-2026-CAP-004', 'ERKAP-2026-CAP-004',
                 'Renovasi Ruang Rapat Direksi',
                 'Renovasi ruang rapat direksi berikut perangkat rapat.',
                 'Sekretariat Perusahaan', 'capex', '532020', 750000000::numeric, 750000000::numeric, 'ditutup'),
                (2026, 'RKAP-2026-OPX-001', 'ERKAP-2026-OPX-001',
                 'Pemeliharaan Gedung Kantor Pusat',
                 'Pemeliharaan bangunan, utilitas, dan fasilitas kantor pusat selama setahun.',
                 'Bagian Umum', 'opex', '511020', 1200000000::numeric, 800000000::numeric, 'aktif'),
                (2026, 'RKAP-2026-OPX-002', 'ERKAP-2026-OPX-002',
                 'Langganan Lisensi Perangkat Lunak',
                 'Perpanjangan lisensi perkantoran dan pendukung operasional.',
                 'Direktorat Teknologi Informasi', 'opex', '511080', 640000000::numeric, 320000000::numeric, 'aktif'),
                (2026, 'RKAP-2026-OPX-003', 'ERKAP-2026-OPX-003',
                 'Jasa Kebersihan dan Keamanan',
                 'Jasa kebersihan dan keamanan gedung kantor selama dua belas bulan.',
                 'Bagian Umum', 'opex', '511040', 960000000::numeric, 720000000::numeric, 'aktif'),
                (2026, 'RKAP-2026-OPX-004', 'ERKAP-2026-OPX-004',
                 'Perjalanan Dinas',
                 'Perjalanan dinas pejabat dan staf pengadaan dalam tahun berjalan.',
                 'Direktorat Pengadaan', 'opex', '511110', 420000000::numeric, 185000000::numeric, 'aktif'),
                (2026, 'RKAP-2026-OPX-005', 'ERKAP-2026-OPX-005',
                 'Pelatihan dan Pengembangan Pegawai',
                 'Pelatihan kompetensi pegawai sesuai rencana pengembangan.',
                 'Bagian Sumber Daya Manusia', 'opex', '511150', 380000000::numeric, 95000000::numeric, 'aktif'),
                (2026, 'RKAP-2026-OPX-006', 'ERKAP-2026-OPX-006',
                 'Alat Tulis dan Operasional Kantor',
                 'Kebutuhan alat tulis, cetak, dan operasional harian kantor.',
                 'Bagian Administrasi', 'opex', '511010', 210000000::numeric, 140000000::numeric, 'aktif'),
                (2026, 'RKAP-2026-OPX-007', 'ERKAP-2026-OPX-007',
                 'Jasa Konsultan Perencanaan Anggaran',
                 'Pendampingan penyusunan rencana kerja dan anggaran tahun berikutnya.',
                 'Bagian Perencanaan', 'opex', '511200', 275000000::numeric, 0::numeric, 'aktif'),
                (2026, 'RKAP-2026-OPX-008', 'ERKAP-2026-OPX-008',
                 'Pemeliharaan Jaringan dan Komunikasi',
                 'Pemeliharaan jaringan, tautan komunikasi, dan perangkat pendukung.',
                 'Direktorat Teknologi Informasi', 'opex', '511090', 540000000::numeric, 540000000::numeric, 'ditutup'),
                (2025, 'RKAP-2025-CAP-001', 'ERKAP-2025-CAP-001',
                 'Pengadaan Laptop Operasional',
                 'Pengadaan laptop pegawai tahun anggaran lalu. Pos sudah ditutup di sistem sumber.',
                 'Direktorat Umum', 'capex', '522010', 450000000::numeric, 448500000::numeric, 'ditutup'),
                (2025, 'RKAP-2025-OPX-001', 'ERKAP-2025-OPX-001',
                 'Pemeliharaan Gedung Tahun Lalu',
                 'Realisasi pemeliharaan gedung tahun anggaran sebelumnya.',
                 'Bagian Umum', 'opex', '511020', 980000000::numeric, 975000000::numeric, 'ditutup')
        ) AS s(tahun, kode, sumber_id, nama, uraian, unit, kategori, akun, pagu, realisasi, status)
        ON CONFLICT ON CONSTRAINT uq_plan_rkap_sumber DO NOTHING
        $sql$,
        v_schema, v_admin, v_admin
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    RAISE NOTICE '321: plan-rkap terdaftar di schema %. Tenant: %. Baris contoh baru: %.', v_schema, v_tenant, v_n;
END $$;
