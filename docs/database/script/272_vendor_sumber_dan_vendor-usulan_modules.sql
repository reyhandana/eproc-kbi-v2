-- =============================================================================
-- 272 — Kolom vendor_sumber + modul vendor-usulan / vendor-usulan-edit
--       + rename meta vendor-approval (Onboarding Penyedia)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 034/136 (vendor), 035 (modul vendor), 148 (vendor-approval)
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/272_vendor_sumber_dan_vendor-usulan_modules.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── DDL: sumber + kontak PIC usulan (tanpa akun) ──
    EXECUTE format($sql$
        ALTER TABLE %I.vendor
            ADD COLUMN IF NOT EXISTS vendor_sumber VARCHAR(16) NOT NULL DEFAULT 'admin',
            ADD COLUMN IF NOT EXISTS vendor_pic_nama VARCHAR(255) NULL,
            ADD COLUMN IF NOT EXISTS vendor_pic_telp VARCHAR(64) NULL,
            ADD COLUMN IF NOT EXISTS vendor_pic_email VARCHAR(255) NULL
    $sql$, v_schema);

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_vendor_sumber'
          AND conrelid = format('%I.vendor', v_schema)::regclass
    ) THEN
        EXECUTE format($sql$
            ALTER TABLE %I.vendor
                ADD CONSTRAINT chk_vendor_sumber
                CHECK (vendor_sumber IN ('usulan', 'registrasi', 'admin'))
        $sql$, v_schema);
    END IF;

    EXECUTE format($sql$
        CREATE INDEX IF NOT EXISTS idx_vendor_sumber
            ON %I.vendor (tenant_id, vendor_sumber)
    $sql$, v_schema);

    EXECUTE format($sql$
        COMMENT ON COLUMN %I.vendor.vendor_sumber IS
            'Asal data: usulan (unit), registrasi (mandiri), admin (entry internal).'
    $sql$, v_schema);

    -- ── vendor-usulan (daftar) ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        SELECT
            'vendor-usulan', 'VendorUsulan', 'Usulan Vendor',
            'Usulan penyedia dari unit — data ringkas; dilengkapi dan diverifikasi lewat onboarding.',
            COALESCE(m.menu, '012;Vendor Management;ti ti-users/'),
            'ti ti-file-plus',
            1, 1, 'tabpanel',
            COALESCE(m.sort_order, 15) + 4,
            md5(random()::text || clock_timestamp()::text),
            NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'vendor'
        ON CONFLICT (module_id) DO UPDATE
        SET name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = 1, onmenu = 1, onview = 'tabpanel',
            updated_at = NOW()
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        VALUES (
            'vendor-usulan', 'VendorUsulan', 'Usulan Vendor',
            'Usulan penyedia dari unit — data ringkas; dilengkapi dan diverifikasi lewat onboarding.',
            '012;Vendor Management;ti ti-users/', 'ti ti-file-plus',
            1, 1, 'tabpanel', 19,
            md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        )
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema);

    -- ── vendor-usulan-edit (form tab) ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        SELECT
            'vendor-usulan-edit', 'VendorUsulanEdit', 'Tambah / Ubah Usulan Vendor',
            'Form usulan penyedia (data ringkas) — dibuka sebagai tab dari Usulan Vendor.',
            m.menu, 'ti ti-pencil', 1, 0, 'panel',
            COALESCE(m.sort_order, 19) + 1,
            md5(random()::text || clock_timestamp()::text),
            NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'vendor-usulan'
        ON CONFLICT (module_id) DO UPDATE
        SET name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            onmenu = 0, onview = 'panel',
            updated_at = NOW()
    $sql$, v_schema, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-usulan', 'data_list', 'data', 'list', 'Daftar usulan vendor', 0, NOW(), NOW()),
            ('vendor-usulan', 'data_get', 'data', 'get', 'Detail usulan vendor', 0, NOW(), NOW()),
            ('vendor-usulan', 'usulan_submit', 'usulan', 'submit', 'Ajukan usulan ke onboarding', 1, NOW(), NOW()),
            ('vendor-usulan', 'usulan_delete', 'usulan', 'delete', 'Hapus usulan draft', 1, NOW(), NOW()),
            ('vendor-usulan-edit', 'data_list', 'data', 'list', 'Buka form usulan', 0, NOW(), NOW()),
            ('vendor-usulan-edit', 'usulan_get', 'usulan', 'get', 'Muat usulan untuk form', 0, NOW(), NOW()),
            ('vendor-usulan-edit', 'usulan_insert', 'usulan', 'insert', 'Buat usulan vendor', 1, NOW(), NOW()),
            ('vendor-usulan-edit', 'usulan_update', 'usulan', 'update', 'Ubah usulan vendor', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'unit-pemohon', 'tim-pengadaan', 'admin-master-data']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, mid, NOW(), NOW()
            FROM unnest(ARRAY['vendor-usulan', 'vendor-usulan-edit']) AS mid
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
              AND EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = mid)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_gid, v_schema);

        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id IN ('vendor-usulan', 'vendor-usulan-edit')
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;

    -- ── vendor-approval → Onboarding Penyedia ──
    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET name = 'Onboarding Penyedia',
            description = 'Antrian persetujuan kelengkapan data penyedia (usulan unit dan registrasi mandiri) sebelum masuk Manajemen Vendor.',
            icon = 'ti ti-file-check',
            updated_at = NOW()
        WHERE module_id = 'vendor-approval'
    $sql$, v_schema);

    RAISE NOTICE '272: vendor_sumber + vendor-usulan (+edit) + meta vendor-approval di schema %.', v_schema;
END $$;
