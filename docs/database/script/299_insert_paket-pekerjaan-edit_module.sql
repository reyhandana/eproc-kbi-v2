-- =============================================================================
-- 299 — Registrasi modul paket-pekerjaan-edit
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- onmenu=0, onview=panel
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/299_insert_paket-pekerjaan-edit_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, created_at, updated_at
        ) VALUES (
            'paket-pekerjaan-edit', 'PaketPekerjaanEdit', 'Apply Paket', 'Wizard Apply paket terbuka.',
            '015;Vendor;ti ti-briefcase/', 'pi pi-send', 1, 0, 'panel', 41, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE SET
            module = EXCLUDED.module, name = EXCLUDED.name, description = EXCLUDED.description,
            menu = EXCLUDED.menu, icon = EXCLUDED.icon, active = EXCLUDED.active,
            onmenu = EXCLUDED.onmenu, onview = EXCLUDED.onview, sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-pekerjaan-edit', 'data_list', 'data', 'list', 'Buka wizard Apply', 0, NOW(), NOW()),
            ('paket-pekerjaan-edit', 'apply_get', 'apply', 'get', 'Muat isian Apply', 0, NOW(), NOW()),
            ('paket-pekerjaan-edit', 'apply_dokumen_upload', 'apply', 'dokumen_upload', 'Unggah berkas persyaratan', 1, NOW(), NOW()),
            ('paket-pekerjaan-edit', 'apply_submit', 'apply', 'submit', 'Kirim Apply', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'paket-pekerjaan-edit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'paket-pekerjaan-edit'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;
END $$;
