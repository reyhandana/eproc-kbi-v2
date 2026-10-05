-- =============================================================================
-- 151 — Registrasi modul dashboard-vendor (halaman utama vendor setelah login)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Modul     : dashboard-vendor (onmenu=1, onview=tab-no-close; dibuka otomatis
--             sebagai first_load_module grup vendor)
-- Grup      : developer (penuh), vendor (own-data, dipaksa di handler)
--
-- Efek skrip ini:
--   1. Insert fw_modules + fw_actions (data_list, stats_summary)
--   2. Grant RBAC ke developer + vendor
--   3. Set fw_groups.meta.first_load_module = 'dashboard-vendor' untuk grup 'vendor'
--      (grup vendor lain yang sudah punya first_load_module custom TIDAK ditimpa)
--
-- Idempoten: INSERT ... ON CONFLICT; UPDATE meta hanya bila key belum di-set
-- Eksekusi manual user (rule 17_sql-eksekusi-manual.md):
--   ./script/run-pg-sql.sh docs/database/script/151_insert_dashboard-vendor_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── fw_modules ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'dashboard-vendor',
            'DashboardVendor',
            'Dashboard',
            'Ringkasan profil, tender, dokumen, dan kontrak Anda sebagai penyedia.',
            '005;Dashboard;ti ti-layout-dashboard/',
            'ti ti-layout-dashboard',
            1,
            1,
            'tab-no-close',
            1,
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
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── fw_actions ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('dashboard-vendor', 'data_list', 'data', 'list', 'Akses modul dashboard vendor', 0, NOW(), NOW()),
            ('dashboard-vendor', 'stats_summary', 'stats', 'summary', 'Ringkasan dashboard vendor (own-data)', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── RBAC: developer (penuh) + vendor (own-data) ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'dashboard-vendor', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'dashboard-vendor'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    -- ── first_load_module grup vendor → dashboard-vendor (hanya bila belum di-set) ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'dashboard-vendor'),
            updated_at = NOW()
        WHERE group_id = 'vendor'
          AND (meta IS NULL OR NULLIF(trim(meta->>'first_load_module'), '') IS NULL)
        $sql$,
        v_schema
    );
END $$;
