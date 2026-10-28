-- =============================================================================
-- 148 — Fitur verifikasi vendor per model: modul Approval Vendor, aksi review kepatuhan, alur dummy
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 117/119 (md_alur*), 120 (pejabat dummy), modul vendor (verifikasi), grup approver / tim-pengadaan
--
-- Model verifikasi (Konfigurasi Mesin Pengadaan → vendor.verification_model):
--   drt_simple        → tombol Verifikasi / Tolak (alasan) di Manajemen Vendor (aksi vendor_verify yang sudah ada)
--   compliance_review → aksi baru vendor_compliance_verify (checklist kepatuhan; setuju → penyedia terverifikasi)
--   staged_onboarding → persetujuan bertahap lewat modul baru vendor-approval + alur master flag vendor_onboarding
-- Isi skrip:
--   1) modul vendor-approval ("Approval Vendor", menu Vendor Management) + aksi data_list/approval_list/get/decide
--   2) aksi vendor_compliance_verify di modul vendor
--   3) grup baru `kepatuhan` (Unit Kepatuhan) + anggota dummy dummy.kabag-adm
--   4) alur dummy "Onboarding Penyedia": Kepala Subbagian Pemilihan Penyedia → Kepala Bagian Pelaksanaan Pengadaan
--      (langkah Jabatan, sehingga pemohon tanpa jabatan seperti PIC penyedia tetap bisa mengajukan)
--   5) hak: vendor-approval → developer (approver dicabut skrip 399); vendor_compliance_verify → developer, tim-pengadaan,
--      admin-master-data, kepatuhan
-- Idempoten: ON CONFLICT / WHERE NOT EXISTS. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/148_insert_vendor_approval_module_dan_alur.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_config_tenant uuid := 'a19e0000-0000-4000-8000-000000000001';
    v_gid text;
    v_actor text;
    v_alur uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$, v_schema) INTO v_actor;

    -- 1) Modul Approval Vendor: menu mengikuti modul vendor.
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'vendor-approval', 'VendorApproval', 'Approval Vendor',
               'Tinjau dan putuskan onboarding penyedia yang diajukan dengan persetujuan bertahap.',
               m.menu, 'ti ti-file-check', 1, 1, 'panel', COALESCE(m.sort_order, 15) + 2,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'vendor'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema, v_schema);

    -- 2) Aksi.
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-approval', 'data_list', 'data', 'list', 'Buka Approval Vendor', 0, NOW(), NOW()),
            ('vendor-approval', 'approval_list', 'approval', 'list', 'Daftar tugas approval penyedia', 0, NOW(), NOW()),
            ('vendor-approval', 'approval_get', 'approval', 'get', 'Detail tugas approval penyedia', 0, NOW(), NOW()),
            ('vendor-approval', 'approval_decide', 'approval', 'decide', 'Putuskan tugas approval penyedia', 1, NOW(), NOW()),
            ('vendor', 'vendor_compliance_verify', 'vendor', 'compliance_verify', 'Verifikasi kepatuhan penyedia', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- 3) Grup Unit Kepatuhan + anggota dummy.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_groups (group_id, name, description, level, active, created_at, updated_at)
        SELECT 'kepatuhan', 'Unit Kepatuhan', 'Unit Kepatuhan — review kepatuhan penyedia (model verifikasi review kepatuhan)', 0, 1, NOW(), NOW()
        WHERE NOT EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'kepatuhan')
    $sql$, v_schema);
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_users (group_id, user_id, created_at, updated_at)
        SELECT 'kepatuhan', u.user_id, NOW(), NOW()
        FROM %1$I.fw_users u
        WHERE u.username = 'dummy.kabag-adm'
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'kepatuhan')
          AND NOT EXISTS (SELECT 1 FROM %1$I.fw_group_has_users x WHERE x.group_id = 'kepatuhan' AND x.user_id = u.user_id)
    $sql$, v_schema);

    -- 4) Alur dummy onboarding penyedia (semua instansi, tanpa rentang nilai).
    EXECUTE format($sql$
        INSERT INTO %1$I.md_alur (tenant_id, instansi_id, alur_nama, alur_keterangan, alur_flag, alur_active, alur_autofill, created_by, updated_by)
        SELECT %2$L::uuid, NULL, 'Onboarding Penyedia', 'Persetujuan bertahap onboarding penyedia: Kasubbag Pemilihan Penyedia → Kabag Pelaksanaan Pengadaan.',
               '["vendor_onboarding"]'::jsonb, 1, 0, %3$L, %3$L
        WHERE NOT EXISTS (SELECT 1 FROM %1$I.md_alur WHERE instansi_id = %2$L::uuid AND alur_nama = 'Onboarding Penyedia')
    $sql$, v_schema, v_instansi, v_actor);
    EXECUTE format($sql$ SELECT alur_id FROM %I.md_alur WHERE tenant_id = %L::uuid AND alur_nama = 'Onboarding Penyedia' $sql$, v_schema, v_instansi) INTO v_alur;
    EXECUTE format($sql$
        INSERT INTO %1$I.md_alur_level
            (tenant_id, alur_id, alur_level_sort, alur_level_deskripsi, alur_step, jabatan_id, approval, edit_all, tembusan, sign,
             alur_aksi, alur_level_active, created_by, updated_by)
        SELECT %2$L::uuid, %3$L::uuid, l.urutan, l.deskripsi, 'Jabatan', j.jabatan_id, 1, 0, 0, 0, 'next', 1, %4$L, %4$L
        FROM (VALUES
            (1, 'Persetujuan Kepala Subbagian Pemilihan Penyedia', 'Kepala Subbagian Pemilihan Penyedia'),
            (2, 'Persetujuan Kepala Bagian Pelaksanaan Pengadaan', 'Kepala Bagian Pelaksanaan Pengadaan')
        ) AS l(urutan, deskripsi, jabatan_nama)
        JOIN %1$I.jabatan j ON j.tenant_id = %2$L::uuid AND j.jabatan_nama = l.jabatan_nama
        WHERE %3$L IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM %1$I.md_alur_level x WHERE x.alur_id = %3$L::uuid AND x.alur_level_sort = l.urutan)
    $sql$, v_schema, v_instansi, v_alur, v_actor);

    -- 5) Hak akses.
    FOREACH v_gid IN ARRAY ARRAY['developer']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'vendor-approval', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'vendor-approval' AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'admin-master-data', 'kepatuhan']
    LOOP
        -- Grup kepatuhan juga perlu membuka modul vendor + daftar/detail.
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'vendor', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, 'vendor', a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'vendor'
              AND a.action_id IN ('data_list', 'vendor_list', 'vendor_get', 'vendor_compliance_verify')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '148: vendor-approval + vendor_compliance_verify + alur Onboarding Penyedia siap (schema %).', v_schema;
END $$;
