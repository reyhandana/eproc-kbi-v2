-- =============================================================================
-- 309 — dashboard-vendor menjadi statistik populasi penyedia
--
-- Schema: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- - Nama menu: Manajemen Penyedia, section 005 Dashboard
-- - onview tabpanel (bukan tab yang tidak bisa ditutup)
-- - Action list_vendor
-- - Cabut grant grup vendor
-- - Grant developer, tim-pengadaan, admin-master-data, executive, admin-sistem
-- Beranda akun penyedia tetap vendor-dashboard.
-- Idempoten. Eksekusi setelah konfirmasi:
--   bash script/run-pg-sql.sh docs/database/script/309_dashboard-vendor_populasi.sql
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
        UPDATE %I.fw_modules
        SET name = 'Manajemen Penyedia',
            description = 'Statistik populasi penyedia terdaftar.',
            onview = 'tabpanel',
            menu = '005;Dashboard;ti ti-layout-dashboard/',
            icon = 'ti ti-building',
            updated_at = NOW()
        WHERE module_id = 'dashboard-vendor'
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES ('dashboard-vendor', 'list_vendor', 'list', 'vendor', 'Daftar penyedia berhalaman', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE group_id = 'vendor' AND module_id = 'dashboard-vendor'
    $sql$, v_schema);

    EXECUTE format($sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE group_id = 'vendor' AND module_id = 'dashboard-vendor'
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'admin-master-data', 'executive', 'admin-sistem']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'dashboard-vendor', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'dashboard-vendor'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_schema, v_gid);
    END LOOP;
END $$;
