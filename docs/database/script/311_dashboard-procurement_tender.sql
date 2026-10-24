-- =============================================================================
-- 311 — Dashboard Procurement: monitoring tender dan penyesuaian RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : dashboard-procurement
--
-- Action aktif:
--   data_list, stats_summary, list_monitoring,
--   dash_procurement, dash_pending_approval
--
-- Action dicabut:
--   dash_vendor, dash_user, dash_executive
--
-- Assign (hanya bila grup ada):
--   developer, tim-pengadaan, tim-pemeriksa,
--   admin-sistem, admin-master-data, executive
--
-- Grup vendor dicabut dari modul ini.
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- Agent tidak menjalankan skrip ini tanpa konfirmasi eksplisit user (rule 23).
-- Eksekusi manual setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/311_dashboard-procurement_tender.sql
-- Setelah sukses: login ulang agar izin boot terbarui.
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
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    -- Menu dan sort_order sengaja tidak diubah; skrip 198 menempatkan modul di section Procurement.
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET name = 'Dashboard Pengadaan',
            description = 'Monitoring portofolio paket tender dan Pending Approval pengadaan.',
            updated_at = NOW()
        WHERE module_id = 'dashboard-procurement'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('dashboard-procurement', 'stats_summary', 'stats', 'summary', 'Ringkasan portofolio paket', 0, NOW(), NOW()),
            ('dashboard-procurement', 'list_monitoring', 'list', 'monitoring', 'Daftar kegiatan pengadaan', 0, NOW(), NOW())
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

    -- Cabut grant action persona sebelum menghapus katalog action.
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE module_id = 'dashboard-procurement'
          AND action_id IN ('dash_vendor', 'dash_user', 'dash_executive')
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_user_has_actions
        WHERE module_id = 'dashboard-procurement'
          AND action_id IN ('dash_vendor', 'dash_user', 'dash_executive')
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_actions
        WHERE module_id = 'dashboard-procurement'
          AND action_id IN ('dash_vendor', 'dash_user', 'dash_executive')
        $sql$,
        v_schema
    );

    -- Vendor tidak lagi memiliki akses modul maupun action dashboard pengadaan.
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE group_id = 'vendor'
          AND module_id = 'dashboard-procurement'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE group_id = 'vendor'
          AND module_id = 'dashboard-procurement'
        $sql$,
        v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'tim-pengadaan',
        'tim-pemeriksa',
        'admin-sistem',
        'admin-master-data',
        'executive'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'dashboard-procurement', NOW(), NOW()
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
            WHERE a.module_id = 'dashboard-procurement'
              AND a.action_id IN (
                  'data_list',
                  'stats_summary',
                  'list_monitoring',
                  'dash_procurement',
                  'dash_pending_approval'
              )
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '311: dashboard-procurement diperbarui untuk monitoring tender di schema % (vendor dicabut; grup yang belum ada dilewati).', v_schema;
END $$;
