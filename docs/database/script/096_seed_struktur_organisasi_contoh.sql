-- =============================================================================
-- 096 — Seed contoh instansi, unit kerja, jabatan, pejabat (jenjang lengkap)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090, 095; ada fw_users (admin / akun demo)
-- Tenant: meta user atau fallback Plan 19 (a19e0000-…)
-- Idempoten: ON CONFLICT kode / WHERE NOT EXISTS
-- Jenjang: Direksi → Direktorat → Bagian → Subbagian
-- Jabatan: Direktur Utama → Direktur → Kabag → Kasubag → Analis/PP → Staf/Pelaksana
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tenant uuid;
    v_actor text;
    v_lv_pusat uuid;
    v_lv_cabang uuid;
    v_inst_kp uuid;
    v_inst_sby uuid;
    v_org_dir_peng uuid;
    v_org_bag_per uuid;
    v_org_dir_keu uuid;
    v_org_kan_sby uuid;
    v_jab_dir_peng uuid;
    v_jab_kabag_per uuid;
    v_jab_staf_per uuid;
    v_jab_dir_keu uuid;
    v_jab_kacab uuid;
    v_uid_admin text;
    v_uid_agung text;
    v_uid_bayu text;
    v_uid_arif text;
    v_uid_demo text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.instansi', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel struktur belum ada. Jalankan 090 (+095) dulu.';
    END IF;

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users
              ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;
    IF v_actor IS NULL OR v_actor = '' THEN
        RAISE EXCEPTION 'Tidak ada fw_users — buat user login dulu.';
    END IF;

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
    ) INTO v_tenant;

    -- Katalog level instansi
    EXECUTE format(
        $sql$
        INSERT INTO %I.instansi_level (
            instansi_level_id, tenant_id, instansi_id, instansi_level_nama, instansi_level_sort,
            created_by, updated_by
        )
        SELECT gen_random_uuid(), %L, NULL, x.nama, x.sort, %L, %L
        FROM (VALUES ('Pusat', 1), ('Regional', 2), ('Cabang', 3)) AS x(nama, sort)
        WHERE NOT EXISTS (
            SELECT 1 FROM %I.instansi_level l
            WHERE l.tenant_id = %L AND l.instansi_level_nama = x.nama AND l.instansi_id IS NULL
        )
        $sql$,
        v_schema, v_tenant, v_actor, v_actor, v_schema, v_tenant
    );

    EXECUTE format(
        $sql$ SELECT instansi_level_id FROM %I.instansi_level
              WHERE tenant_id = %L AND instansi_level_nama = 'Pusat' AND instansi_id IS NULL LIMIT 1 $sql$,
        v_schema, v_tenant
    ) INTO v_lv_pusat;
    EXECUTE format(
        $sql$ SELECT instansi_level_id FROM %I.instansi_level
              WHERE tenant_id = %L AND instansi_level_nama = 'Cabang' AND instansi_id IS NULL LIMIT 1 $sql$,
        v_schema, v_tenant
    ) INTO v_lv_cabang;

    -- Jenjang unit: Pusat (Direksi…Subbagian), Cabang (Kantor Cabang…Subbagian)
    EXECUTE format(
        $sql$
        INSERT INTO %I.organisasi_level (
            organisasi_level_id, tenant_id, instansi_level_id, organisasi_level_nama, organisasi_level_sort,
            created_by, updated_by
        )
        SELECT gen_random_uuid(), %L, %L, x.nama, x.sort, %L, %L
        FROM (VALUES
            ('Direksi', 0),
            ('Direktorat', 1),
            ('Bagian', 2),
            ('Subbagian', 3)
        ) AS x(nama, sort)
        WHERE %L IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM %I.organisasi_level o
              WHERE o.instansi_level_id = %L AND o.organisasi_level_sort = x.sort
          )
        $sql$,
        v_schema, v_tenant, v_lv_pusat, v_actor, v_actor, v_lv_pusat, v_schema, v_lv_pusat
    );
    EXECUTE format(
        $sql$
        INSERT INTO %I.organisasi_level (
            organisasi_level_id, tenant_id, instansi_level_id, organisasi_level_nama, organisasi_level_sort,
            created_by, updated_by
        )
        SELECT gen_random_uuid(), %L, %L, x.nama, x.sort, %L, %L
        FROM (VALUES
            ('Kantor Cabang', 1),
            ('Bagian', 2),
            ('Subbagian', 3)
        ) AS x(nama, sort)
        WHERE %L IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM %I.organisasi_level o
              WHERE o.instansi_level_id = %L AND o.organisasi_level_sort = x.sort
          )
        $sql$,
        v_schema, v_tenant, v_lv_cabang, v_actor, v_actor, v_lv_cabang, v_schema, v_lv_cabang
    );
    EXECUTE format(
        $sql$
        UPDATE %I.organisasi_level
        SET organisasi_level_nama = 'Kantor Cabang', updated_at = now()
        WHERE instansi_level_id = %L AND organisasi_level_sort = 1
          AND organisasi_level_nama = 'Direktorat'
        $sql$,
        v_schema, v_lv_cabang
    );

    -- Instansi
    EXECUTE format(
        $sql$
        INSERT INTO %I.instansi (
            instansi_id, tenant_id, instansi_kode, instansi_nama, instansi_singkat, instansi_alamat,
            level_instansi_id, parent_id, created_by, updated_by
        ) VALUES (
            'a19e0100-0000-4000-8000-000000000001', %L, 'KP', 'Kantor Pusat PT Contoh Pengadaan', 'Pusat',
            'Jl. Sudirman No. 1, Jakarta', %L, NULL, %L, %L
        )
        ON CONFLICT (tenant_id, instansi_kode) DO UPDATE
        SET instansi_nama = EXCLUDED.instansi_nama,
            instansi_singkat = EXCLUDED.instansi_singkat,
            level_instansi_id = EXCLUDED.level_instansi_id,
            updated_at = now()
        $sql$,
        v_schema, v_tenant, v_lv_pusat, v_actor, v_actor
    );
    EXECUTE format(
        $sql$ SELECT instansi_id FROM %I.instansi WHERE tenant_id = %L AND instansi_kode = 'KP' $sql$,
        v_schema, v_tenant
    ) INTO v_inst_kp;

    EXECUTE format(
        $sql$
        INSERT INTO %I.instansi (
            instansi_id, tenant_id, instansi_kode, instansi_nama, instansi_singkat, instansi_alamat,
            level_instansi_id, parent_id, created_by, updated_by
        ) VALUES (
            'a19e0100-0000-4000-8000-000000000002', %L, 'CAB-SBY', 'Cabang Surabaya', 'SBY',
            'Jl. Basuki Rahmat No. 10, Surabaya', %L, %L, %L, %L
        )
        ON CONFLICT (tenant_id, instansi_kode) DO UPDATE
        SET instansi_nama = EXCLUDED.instansi_nama,
            parent_id = EXCLUDED.parent_id,
            level_instansi_id = EXCLUDED.level_instansi_id,
            updated_at = now()
        $sql$,
        v_schema, v_tenant, v_lv_cabang, v_inst_kp, v_actor, v_actor
    );
    EXECUTE format(
        $sql$ SELECT instansi_id FROM %I.instansi WHERE tenant_id = %L AND instansi_kode = 'CAB-SBY' $sql$,
        v_schema, v_tenant
    ) INTO v_inst_sby;

    -- Unit: insert dulu tanpa parent, lalu tautkan induk lewat kode
    EXECUTE format(
        $sql$
        INSERT INTO %I.organisasi (
            organisasi_id, tenant_id, instansi_id, instansi_level_id, parent_id,
            organisasi_kode, organisasi_nama, organisasi_nama_singkat, level_sort, active,
            created_by, updated_by
        )
        SELECT gen_random_uuid(), %L, i.instansi_id, i.level_instansi_id, NULL,
               s.kode, s.nama, s.singkat, s.level_sort, 1, %L, %L
        FROM (VALUES
            ('KP',      'DIRUT',        'Direksi',                              'Direksi',           0),
            ('KP',      'DIR-PENG',     'Direktorat Pengadaan',                 'Dit. Pengadaan',    1),
            ('KP',      'BAG-PER',      'Bagian Perencanaan Pengadaan',         'Bag. Perencanaan',  2),
            ('KP',      'SUB-RUP',      'Subbagian Perencanaan dan RUP',        'Sub. RUP',          3),
            ('KP',      'SUB-HPS',      'Subbagian HPS dan Spesifikasi',        'Sub. HPS',          3),
            ('KP',      'BAG-PEL',      'Bagian Pelaksanaan Pengadaan',         'Bag. Pelaksanaan',  2),
            ('KP',      'SUB-TDR',      'Subbagian Pemilihan Penyedia',         'Sub. Tender',       3),
            ('KP',      'SUB-KTR',      'Subbagian Kontrak',                    'Sub. Kontrak',      3),
            ('KP',      'BAG-ADM',      'Bagian Administrasi Pengadaan',        'Bag. Administrasi', 2),
            ('KP',      'SUB-DOK',      'Subbagian Dokumentasi dan Arsip',      'Sub. Dokumentasi',  3),
            ('KP',      'DIR-KEU',      'Direktorat Keuangan',                  'Dit. Keuangan',     1),
            ('KP',      'BAG-ANG',      'Bagian Anggaran',                      'Bag. Anggaran',     2),
            ('KP',      'SUB-RKA',      'Subbagian Rencana Kerja Anggaran',     'Sub. RKA',          3),
            ('KP',      'BAG-BYR',      'Bagian Pembayaran',                    'Bag. Pembayaran',   2),
            ('KP',      'SUB-BYR',      'Subbagian Verifikasi Pembayaran',      'Sub. Verifikasi',   3),
            ('CAB-SBY', 'KAN-SBY',      'Kantor Cabang Surabaya',               'Kan. SBY',          1),
            ('CAB-SBY', 'BAG-PENG-SBY', 'Bagian Pengadaan Cabang',              'Bag. Pengadaan',    2),
            ('CAB-SBY', 'SUB-TDR-SBY',  'Subbagian Tender Cabang',              'Sub. Tender SBY',   3)
        ) AS s(instansi_kode, kode, nama, singkat, level_sort)
        JOIN %I.instansi i ON i.tenant_id = %L AND i.instansi_kode = s.instansi_kode
        ON CONFLICT (instansi_id, organisasi_kode) DO UPDATE
        SET organisasi_nama = EXCLUDED.organisasi_nama,
            organisasi_nama_singkat = EXCLUDED.organisasi_nama_singkat,
            level_sort = EXCLUDED.level_sort,
            updated_at = now()
        $sql$,
        v_schema, v_tenant, v_actor, v_actor, v_schema, v_tenant
    );

    EXECUTE format(
        $sql$
        UPDATE %I.organisasi o
        SET parent_id = p.organisasi_id, updated_at = now()
        FROM (VALUES
            ('KP',      'DIR-PENG',     'DIRUT'),
            ('KP',      'BAG-PER',      'DIR-PENG'),
            ('KP',      'SUB-RUP',      'BAG-PER'),
            ('KP',      'SUB-HPS',      'BAG-PER'),
            ('KP',      'BAG-PEL',      'DIR-PENG'),
            ('KP',      'SUB-TDR',      'BAG-PEL'),
            ('KP',      'SUB-KTR',      'BAG-PEL'),
            ('KP',      'BAG-ADM',      'DIR-PENG'),
            ('KP',      'SUB-DOK',      'BAG-ADM'),
            ('KP',      'DIR-KEU',      'DIRUT'),
            ('KP',      'BAG-ANG',      'DIR-KEU'),
            ('KP',      'SUB-RKA',      'BAG-ANG'),
            ('KP',      'BAG-BYR',      'DIR-KEU'),
            ('KP',      'SUB-BYR',      'BAG-BYR'),
            ('CAB-SBY', 'BAG-PENG-SBY', 'KAN-SBY'),
            ('CAB-SBY', 'SUB-TDR-SBY',  'BAG-PENG-SBY')
        ) AS s(instansi_kode, kode, parent_kode)
        JOIN %I.instansi i ON i.tenant_id = %L AND i.instansi_kode = s.instansi_kode
        JOIN %I.organisasi p ON p.instansi_id = i.instansi_id AND p.organisasi_kode = s.parent_kode
        WHERE o.instansi_id = i.instansi_id AND o.organisasi_kode = s.kode
        $sql$,
        v_schema, v_schema, v_tenant, v_schema
    );

    -- Jabatan: kepala unit + jenjang di bawahnya sampai staf/pelaksana
    EXECUTE format(
        $sql$
        INSERT INTO %I.jabatan (
            jabatan_id, tenant_id, instansi_id, organisasi_id, organisasi_kode,
            jabatan_kode, jabatan_nama, jabatan_singkat, status_kepala, level_sort, active,
            created_by, updated_by
        )
        SELECT gen_random_uuid(), %L, i.instansi_id, o.organisasi_id, o.organisasi_kode,
               s.jab_kode, s.jab_nama, s.singkat, s.kepala, s.level_sort, 1, %L, %L
        FROM (VALUES
            -- Direksi
            ('KP', 'DIRUT',        'DIRUT',         'Direktur Utama',                              'Dirut',            1, 0),
            ('KP', 'DIRUT',        'SEK-DIR',       'Sekretaris Direksi',                          'Sekdir',           0, 0),
            -- Direktorat Pengadaan
            ('KP', 'DIR-PENG',     'DIR-PENG',      'Direktur Pengadaan',                           'Dir. Pengadaan',   1, 1),
            -- Bagian Perencanaan
            ('KP', 'BAG-PER',      'KABAG-PER',     'Kepala Bagian Perencanaan Pengadaan',         'Kabag Perencanaan',1, 2),
            ('KP', 'BAG-PER',      'STAF-PER',      'Staf Perencanaan Pengadaan',                   'Staf Perencanaan', 0, 2),
            ('KP', 'SUB-RUP',      'KASUB-RUP',     'Kepala Subbagian Perencanaan dan RUP',        'Kasubag RUP',      1, 3),
            ('KP', 'SUB-RUP',      'ANALIS-RUP',    'Analis Perencanaan Pengadaan',                 'Analis RUP',       0, 3),
            ('KP', 'SUB-RUP',      'STAF-RUP',      'Staf Perencanaan dan RUP',                     'Staf RUP',         0, 3),
            ('KP', 'SUB-HPS',      'KASUB-HPS',     'Kepala Subbagian HPS dan Spesifikasi',        'Kasubag HPS',      1, 3),
            ('KP', 'SUB-HPS',      'ANALIS-HPS',    'Analis HPS',                                   'Analis HPS',       0, 3),
            ('KP', 'SUB-HPS',      'STAF-HPS',      'Staf HPS',                                     'Staf HPS',         0, 3),
            -- Bagian Pelaksanaan
            ('KP', 'BAG-PEL',      'KABAG-PEL',     'Kepala Bagian Pelaksanaan Pengadaan',         'Kabag Pelaksanaan',1, 2),
            ('KP', 'SUB-TDR',      'KASUB-TDR',     'Kepala Subbagian Pemilihan Penyedia',         'Kasubag Tender',   1, 3),
            ('KP', 'SUB-TDR',      'PP',            'Pejabat Pengadaan',                            'PP',               0, 3),
            ('KP', 'SUB-TDR',      'STAF-TDR',      'Staf Tender',                                  'Staf Tender',      0, 3),
            ('KP', 'SUB-KTR',      'KASUB-KTR',     'Kepala Subbagian Kontrak',                    'Kasubag Kontrak',  1, 3),
            ('KP', 'SUB-KTR',      'ANALIS-KTR',    'Analis Kontrak',                               'Analis Kontrak',   0, 3),
            ('KP', 'SUB-KTR',      'STAF-KTR',      'Staf Kontrak',                                 'Staf Kontrak',     0, 3),
            -- Bagian Administrasi
            ('KP', 'BAG-ADM',      'KABAG-ADM',     'Kepala Bagian Administrasi Pengadaan',        'Kabag Administrasi',1, 2),
            ('KP', 'SUB-DOK',      'KASUB-DOK',     'Kepala Subbagian Dokumentasi dan Arsip',      'Kasubag Dokumen',  1, 3),
            ('KP', 'SUB-DOK',      'STAF-ARSIP',    'Staf Arsip',                                   'Staf Arsip',       0, 3),
            ('KP', 'SUB-DOK',      'PELAKSANA-ADM', 'Pelaksana Administrasi',                       'Pelaksana Adm',    0, 3),
            -- Direktorat Keuangan
            ('KP', 'DIR-KEU',      'DIR-KEU',       'Direktur Keuangan',                            'Dir. Keuangan',    1, 1),
            ('KP', 'BAG-ANG',      'KABAG-ANG',     'Kepala Bagian Anggaran',                       'Kabag Anggaran',   1, 2),
            ('KP', 'SUB-RKA',      'KASUB-RKA',     'Kepala Subbagian Rencana Kerja Anggaran',     'Kasubag RKA',      1, 3),
            ('KP', 'SUB-RKA',      'STAF-ANG',      'Staf Anggaran',                                'Staf Anggaran',    0, 3),
            ('KP', 'BAG-BYR',      'KABAG-BYR',     'Kepala Bagian Pembayaran',                     'Kabag Pembayaran', 1, 2),
            ('KP', 'SUB-BYR',      'KASUB-BYR',     'Kepala Subbagian Verifikasi Pembayaran',      'Kasubag Verifikasi',1, 3),
            ('KP', 'SUB-BYR',      'STAF-BYR',      'Staf Pembayaran',                              'Staf Pembayaran',  0, 3),
            -- Cabang Surabaya
            ('CAB-SBY', 'KAN-SBY',      'KACAB-SBY',     'Kepala Cabang Surabaya',              'Kacab SBY',        1, 1),
            ('CAB-SBY', 'BAG-PENG-SBY', 'KABAG-PENG-SBY','Kepala Bagian Pengadaan Cabang',     'Kabag Pengadaan SBY', 1, 2),
            ('CAB-SBY', 'SUB-TDR-SBY',  'KASUB-TDR-SBY', 'Kepala Subbagian Tender Cabang',     'Kasubag Tender SBY', 1, 3),
            ('CAB-SBY', 'SUB-TDR-SBY',  'STAF-PENG-SBY', 'Staf Pengadaan Cabang',               'Staf Pengadaan SBY', 0, 3),
            ('CAB-SBY', 'SUB-TDR-SBY',  'PELAKSANA-SBY', 'Pelaksana Tender Cabang',             'Pelaksana SBY',    0, 3)
        ) AS s(instansi_kode, org_kode, jab_kode, jab_nama, singkat, kepala, level_sort)
        JOIN %I.instansi i ON i.tenant_id = %L AND i.instansi_kode = s.instansi_kode
        JOIN %I.organisasi o ON o.instansi_id = i.instansi_id AND o.organisasi_kode = s.org_kode
        ON CONFLICT (instansi_id, jabatan_kode) DO UPDATE
        SET jabatan_nama = EXCLUDED.jabatan_nama,
            organisasi_id = EXCLUDED.organisasi_id,
            organisasi_kode = EXCLUDED.organisasi_kode,
            jabatan_singkat = EXCLUDED.jabatan_singkat,
            status_kepala = EXCLUDED.status_kepala,
            level_sort = EXCLUDED.level_sort,
            updated_at = now()
        $sql$,
        v_schema, v_tenant, v_actor, v_actor, v_schema, v_tenant, v_schema
    );

    EXECUTE format(
        $sql$ SELECT organisasi_id FROM %I.organisasi WHERE instansi_id = %L AND organisasi_kode = 'DIR-PENG' $sql$,
        v_schema, v_inst_kp
    ) INTO v_org_dir_peng;
    EXECUTE format(
        $sql$ SELECT organisasi_id FROM %I.organisasi WHERE instansi_id = %L AND organisasi_kode = 'BAG-PER' $sql$,
        v_schema, v_inst_kp
    ) INTO v_org_bag_per;
    EXECUTE format(
        $sql$ SELECT organisasi_id FROM %I.organisasi WHERE instansi_id = %L AND organisasi_kode = 'DIR-KEU' $sql$,
        v_schema, v_inst_kp
    ) INTO v_org_dir_keu;
    EXECUTE format(
        $sql$ SELECT organisasi_id FROM %I.organisasi WHERE instansi_id = %L AND organisasi_kode = 'KAN-SBY' $sql$,
        v_schema, v_inst_sby
    ) INTO v_org_kan_sby;
    EXECUTE format(
        $sql$ SELECT jabatan_id FROM %I.jabatan WHERE instansi_id = %L AND jabatan_kode = 'DIR-PENG' $sql$,
        v_schema, v_inst_kp
    ) INTO v_jab_dir_peng;
    EXECUTE format(
        $sql$ SELECT jabatan_id FROM %I.jabatan WHERE instansi_id = %L AND jabatan_kode = 'KABAG-PER' $sql$,
        v_schema, v_inst_kp
    ) INTO v_jab_kabag_per;
    EXECUTE format(
        $sql$ SELECT jabatan_id FROM %I.jabatan WHERE instansi_id = %L AND jabatan_kode = 'STAF-PER' $sql$,
        v_schema, v_inst_kp
    ) INTO v_jab_staf_per;
    EXECUTE format(
        $sql$ SELECT jabatan_id FROM %I.jabatan WHERE instansi_id = %L AND jabatan_kode = 'DIR-KEU' $sql$,
        v_schema, v_inst_kp
    ) INTO v_jab_dir_keu;
    EXECUTE format(
        $sql$ SELECT jabatan_id FROM %I.jabatan WHERE instansi_id = %L AND jabatan_kode = 'KACAB-SBY' $sql$,
        v_schema, v_inst_sby
    ) INTO v_jab_kacab;

    EXECUTE format($sql$ SELECT user_id FROM %I.fw_users WHERE username = 'admin' LIMIT 1 $sql$, v_schema) INTO v_uid_admin;
    EXECUTE format($sql$ SELECT user_id FROM %I.fw_users WHERE username = 'agung' LIMIT 1 $sql$, v_schema) INTO v_uid_agung;
    EXECUTE format($sql$ SELECT user_id FROM %I.fw_users WHERE username = 'bayu' LIMIT 1 $sql$, v_schema) INTO v_uid_bayu;
    EXECUTE format($sql$ SELECT user_id FROM %I.fw_users WHERE username = 'arif' LIMIT 1 $sql$, v_schema) INTO v_uid_arif;
    EXECUTE format($sql$ SELECT user_id FROM %I.fw_users WHERE username = 'akun.demo' LIMIT 1 $sql$, v_schema) INTO v_uid_demo;

    IF v_uid_admin IS NOT NULL THEN
        EXECUTE format(
            $sql$
            INSERT INTO %I.user_jabatan (
                user_jabatan_id, tenant_id, user_id, instansi_id, organisasi_id, jabatan_id,
                active, is_primary, jabatan_nama, jabatan_kode, organisasi_nama, organisasi_kode,
                created_by, updated_by
            )
            SELECT gen_random_uuid(), %L, %L, %L, %L, %L, 1, 1,
                   'Direktur Pengadaan', 'DIR-PENG', 'Direktorat Pengadaan', 'DIR-PENG', %L, %L
            WHERE NOT EXISTS (
                SELECT 1 FROM %I.user_jabatan uj
                WHERE uj.user_id = %L AND uj.jabatan_id = %L AND uj.active = 1
            )
            $sql$,
            v_schema, v_tenant, v_uid_admin, v_inst_kp, v_org_dir_peng, v_jab_dir_peng, v_actor, v_actor,
            v_schema, v_uid_admin, v_jab_dir_peng
        );
        EXECUTE format(
            $sql$ INSERT INTO %I.user_instansi (user_id, instansi_id, tenant_id)
                  VALUES (%L, %L, %L) ON CONFLICT (user_id, instansi_id) DO NOTHING $sql$,
            v_schema, v_uid_admin, v_inst_kp, v_tenant
        );
    END IF;

    IF v_uid_agung IS NOT NULL THEN
        EXECUTE format(
            $sql$
            INSERT INTO %I.user_jabatan (
                user_jabatan_id, tenant_id, user_id, instansi_id, organisasi_id, jabatan_id,
                active, is_primary, jabatan_nama, jabatan_kode, organisasi_nama, organisasi_kode,
                created_by, updated_by
            )
            SELECT gen_random_uuid(), %L, %L, %L, %L, %L, 1, 1,
                   'Kepala Bagian Perencanaan Pengadaan', 'KABAG-PER', 'Bagian Perencanaan Pengadaan', 'BAG-PER', %L, %L
            WHERE NOT EXISTS (
                SELECT 1 FROM %I.user_jabatan uj
                WHERE uj.user_id = %L AND uj.jabatan_id = %L AND uj.active = 1
            )
            $sql$,
            v_schema, v_tenant, v_uid_agung, v_inst_kp, v_org_bag_per, v_jab_kabag_per, v_actor, v_actor,
            v_schema, v_uid_agung, v_jab_kabag_per
        );
        EXECUTE format(
            $sql$ INSERT INTO %I.user_instansi (user_id, instansi_id, tenant_id)
                  VALUES (%L, %L, %L) ON CONFLICT (user_id, instansi_id) DO NOTHING $sql$,
            v_schema, v_uid_agung, v_inst_kp, v_tenant
        );
    END IF;

    IF v_uid_bayu IS NOT NULL THEN
        EXECUTE format(
            $sql$
            INSERT INTO %I.user_jabatan (
                user_jabatan_id, tenant_id, user_id, instansi_id, organisasi_id, jabatan_id,
                active, is_primary, jabatan_nama, jabatan_kode, organisasi_nama, organisasi_kode,
                created_by, updated_by
            )
            SELECT gen_random_uuid(), %L, %L, %L, %L, %L, 1, 1,
                   'Staf Perencanaan Pengadaan', 'STAF-PER', 'Bagian Perencanaan Pengadaan', 'BAG-PER', %L, %L
            WHERE NOT EXISTS (
                SELECT 1 FROM %I.user_jabatan uj
                WHERE uj.user_id = %L AND uj.jabatan_id = %L AND uj.active = 1
            )
            $sql$,
            v_schema, v_tenant, v_uid_bayu, v_inst_kp, v_org_bag_per, v_jab_staf_per, v_actor, v_actor,
            v_schema, v_uid_bayu, v_jab_staf_per
        );
        EXECUTE format(
            $sql$ INSERT INTO %I.user_instansi (user_id, instansi_id, tenant_id)
                  VALUES (%L, %L, %L) ON CONFLICT (user_id, instansi_id) DO NOTHING $sql$,
            v_schema, v_uid_bayu, v_inst_kp, v_tenant
        );
    END IF;

    IF v_uid_arif IS NOT NULL THEN
        EXECUTE format(
            $sql$
            INSERT INTO %I.user_jabatan (
                user_jabatan_id, tenant_id, user_id, instansi_id, organisasi_id, jabatan_id,
                active, is_primary, jabatan_nama, jabatan_kode, organisasi_nama, organisasi_kode,
                created_by, updated_by
            )
            SELECT gen_random_uuid(), %L, %L, %L, %L, %L, 1, 1,
                   'Direktur Keuangan', 'DIR-KEU', 'Direktorat Keuangan', 'DIR-KEU', %L, %L
            WHERE NOT EXISTS (
                SELECT 1 FROM %I.user_jabatan uj
                WHERE uj.user_id = %L AND uj.jabatan_id = %L AND uj.active = 1
            )
            $sql$,
            v_schema, v_tenant, v_uid_arif, v_inst_kp, v_org_dir_keu, v_jab_dir_keu, v_actor, v_actor,
            v_schema, v_uid_arif, v_jab_dir_keu
        );
        EXECUTE format(
            $sql$ INSERT INTO %I.user_instansi (user_id, instansi_id, tenant_id)
                  VALUES (%L, %L, %L) ON CONFLICT (user_id, instansi_id) DO NOTHING $sql$,
            v_schema, v_uid_arif, v_inst_kp, v_tenant
        );
    END IF;

    IF v_uid_demo IS NOT NULL THEN
        EXECUTE format(
            $sql$
            INSERT INTO %I.user_jabatan (
                user_jabatan_id, tenant_id, user_id, instansi_id, organisasi_id, jabatan_id,
                active, is_primary, jabatan_nama, jabatan_kode, organisasi_nama, organisasi_kode,
                created_by, updated_by
            )
            SELECT gen_random_uuid(), %L, %L, %L, %L, %L, 1, 1,
                   'Kepala Cabang Surabaya', 'KACAB-SBY', 'Kantor Cabang Surabaya', 'KAN-SBY', %L, %L
            WHERE NOT EXISTS (
                SELECT 1 FROM %I.user_jabatan uj
                WHERE uj.user_id = %L AND uj.jabatan_id = %L AND uj.active = 1
            )
            $sql$,
            v_schema, v_tenant, v_uid_demo, v_inst_sby, v_org_kan_sby, v_jab_kacab, v_actor, v_actor,
            v_schema, v_uid_demo, v_jab_kacab
        );
        EXECUTE format(
            $sql$ INSERT INTO %I.user_instansi (user_id, instansi_id, tenant_id)
                  VALUES (%L, %L, %L) ON CONFLICT (user_id, instansi_id) DO NOTHING $sql$,
            v_schema, v_uid_demo, v_inst_sby, v_tenant
        );
    END IF;

    RAISE NOTICE 'Seed struktur lengkap: KP + CAB-SBY, 18 unit, 34 jabatan (Dirut sampai pelaksana).';
END $$;
