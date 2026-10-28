-- =============================================================================
-- 425 — Registrasi modul home-unit-pemohon
--
-- Target PostgreSQL:
--   host     : dari apps/api/.env (DB_HOST)
--   database : dari apps/api/.env (DB_NAME)
--   schema   : DB_PG_SCHEMA=eproc (apps/api/.env)
--
-- Menu: 005;Dashboard;ti ti-layout-dashboard/ · sort_order 1 · onmenu=1 · onview=tab-no-close
-- Action: data_list, stats_summary, user_instansi_picklist (log=0)
-- Grup: developer, unit-pemohon
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit terpisah.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/425_insert_home-unit-pemohon_module.sql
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
            'home-unit-pemohon', 'HomeUnitPemohon', 'Beranda Pemohon',
            'Beranda pekerjaan unit pemohon: draf, menunggu, dikembalikan, dan disetujui tahun ini.',
            '005;Dashboard;ti ti-layout-dashboard/', 'ti ti-home',
            1, 1, 'tab-no-close', 1, NOW(), NOW()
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
            ('home-unit-pemohon', 'data_list', 'data', 'list', 'Akses Beranda Pemohon', 0, NOW(), NOW()),
            ('home-unit-pemohon', 'stats_summary', 'stats', 'summary', 'Ringkasan Beranda Pemohon', 0, NOW(), NOW()),
            ('home-unit-pemohon', 'user_instansi_picklist', 'picklist', 'user_instansi', 'Picklist instansi actor', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'unit-pemohon']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'home-unit-pemohon', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'home-unit-pemohon'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;
END $$;
