-- =============================================================================
-- 431 — Registrasi modul home-executive
--
-- Target PostgreSQL:
--   host     : dari apps/api/.env (DB_HOST)
--   database : dari apps/api/.env (DB_NAME)
--   schema   : DB_PG_SCHEMA=eproc (apps/api/.env)
--
-- Menu: 003;BERANDA;ti ti-home/ · sort_order 5 · onmenu=1 · onview=tab-no-close
-- Action: data_list, stats_summary, picklist_user_instansi (log=0)
-- Grup: developer, executive
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit terpisah.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/431_insert_home-executive_module.sql
-- Setelah sukses: login ulang agar izin boot terbarui.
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
            'home-executive', 'HomeExecutive', 'Beranda Eksekutif',
            'Beranda pimpinan: ringkasan RUP, PR, paket berjalan, dan kontrak aktif se-instansi. Bukan pengganti Dashboard Eksekutif.',
            '003;BERANDA;ti ti-home/', 'ti ti-home',
            1, 1, 'tab-no-close', 5, NOW(), NOW()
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
            ('home-executive', 'data_list', 'data', 'list', 'Akses Beranda Eksekutif', 0, NOW(), NOW()),
            ('home-executive', 'stats_summary', 'stats', 'summary', 'Ringkasan Beranda Eksekutif', 0, NOW(), NOW()),
            ('home-executive', 'picklist_user_instansi', 'picklist', 'user_instansi', 'Picklist instansi actor', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'executive']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'home-executive', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'home-executive'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;
END $$;
