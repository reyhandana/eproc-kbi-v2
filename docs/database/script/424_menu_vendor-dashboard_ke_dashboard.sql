-- =============================================================================
-- 424 — vendor-dashboard masuk section Dashboard
--
-- Target PostgreSQL:
--   host / database / schema : DB_* / DB_PG_SCHEMA di apps/api/.env
--   schema proyek ini        : eproc
--
-- Perubahan:
--   vendor-dashboard menu 016;Portal Vendor → 005;Dashboard
--   sort_order 8 (setelah dashboard-kinerja-vendor = 7)
--   onmenu=1, onview=tab-no-close (first_load grup vendor tetap)
--
-- RBAC tidak dicabut: grant developer + vendor diulang idempotent (module_id).
-- Staf tanpa grant vendor-dashboard tidak melihat item ini di sidebar.
--
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/424_menu_vendor-dashboard_ke_dashboard.sql
-- Setelah sukses: login ulang agar boot menu termuat.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_menu text := '005;Dashboard;ti ti-layout-dashboard/';
    v_gid text;
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET
            menu = %L,
            onmenu = 1,
            onview = 'tab-no-close',
            sort_order = 8,
            updated_at = NOW()
        WHERE module_id = 'vendor-dashboard'
        $sql$,
        v_schema,
        v_menu
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    IF v_n < 1 THEN
        RAISE EXCEPTION 'Modul vendor-dashboard tidak ditemukan di schema %.', v_schema;
    END IF;

    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'vendor-dashboard', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'vendor-dashboard'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE
        '424: vendor-dashboard → Dashboard (005) sort 8, % baris, schema %. Login ulang.',
        v_n, v_schema;
END $$;
