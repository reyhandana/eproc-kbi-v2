-- =============================================================================
-- 469 — Registrasi modul vendor-profile-view (profil penyedia) + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: modul vendor terdaftar
-- Modul     : vendor-profile-view (onmenu=0, onview=panel; dibuka dari vendor)
-- Hak aksi disalin dari modul vendor untuk action_id yang sama.
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/469_insert_vendor-profile-view_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mid text := 'vendor-profile-view';
    v_menu text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format('SELECT menu FROM %I.fw_modules WHERE module_id = %L', v_schema, 'vendor')
        INTO v_menu;
    IF v_menu IS NULL THEN
        RAISE EXCEPTION 'Modul vendor belum terdaftar di schema %.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'vendor-profile-view',
            'VendorProfileView',
            'Detail Penyedia',
            'Profil penyedia — identitas, legalitas, verifikasi, kinerja, dan aktivitas.',
            %L,
            'ti ti-eye',
            1, 0, 'panel', 16, NULL, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET
            module = EXCLUDED.module,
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
        v_schema,
        v_menu
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-profile-view', 'data_list', 'data', 'list', 'Buka profil penyedia', 0, NOW(), NOW()),
            ('vendor-profile-view', 'vendor_get', 'vendor', 'get', 'Detail penyedia', 0, NOW(), NOW()),
            ('vendor-profile-view', 'vendor_submit', 'vendor', 'submit', 'Ajukan verifikasi dari profil', 1, NOW(), NOW()),
            ('vendor-profile-view', 'vendor_delete', 'vendor', 'delete', 'Hapus penyedia draft dari profil', 1, NOW(), NOW()),
            ('vendor-profile-view', 'vendor_verify', 'vendor', 'verify', 'Keputusan verifikasi sederhana dari profil', 1, NOW(), NOW()),
            ('vendor-profile-view', 'vendor_compliance_verify', 'vendor', 'compliance_verify', 'Buka verifikasi kepatuhan dari profil', 1, NOW(), NOW()),
            ('vendor-profile-view', 'vendor_blacklist', 'vendor', 'blacklist', 'Catat daftar hitam dari profil', 1, NOW(), NOW()),
            ('vendor-profile-view', 'vendor_skor_submit', 'vendor_skor', 'submit', 'Nilai kinerja dari profil', 1, NOW(), NOW()),
            ('vendor-profile-view', 'vendor_tiket_create', 'vendor_tiket', 'create', 'Buat tiket helpdesk dari profil', 1, NOW(), NOW()),
            ('vendor-profile-view', 'vendor_tiket_resolve', 'vendor_tiket', 'resolve', 'Tindak lanjut tiket dari profil', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT g.group_id, %L, NOW(), NOW()
        FROM %I.fw_group_has_modules g
        WHERE g.module_id = 'vendor'
          AND EXISTS (SELECT 1 FROM %I.fw_groups x WHERE x.group_id = g.group_id)
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_mid, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, %L, g.action_id, NOW(), NOW()
        FROM %I.fw_group_has_actions g
        WHERE g.module_id = 'vendor'
          AND g.action_id IN (
              'data_list',
              'vendor_get',
              'vendor_submit',
              'vendor_delete',
              'vendor_verify',
              'vendor_compliance_verify',
              'vendor_blacklist',
              'vendor_skor_submit',
              'vendor_tiket_create',
              'vendor_tiket_resolve'
          )
          AND EXISTS (
              SELECT 1 FROM %I.fw_actions a
              WHERE a.module_id = %L AND a.action_id = g.action_id
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_mid, v_schema, v_schema, v_mid
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'developer', %L, NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_mid, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = %L
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_mid, v_schema
    );

    RAISE NOTICE 'Modul vendor-profile-view terdaftar di schema %.', v_schema;
END $$;
