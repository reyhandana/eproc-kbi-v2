-- =============================================================================
-- 415 — RBAC approver: grant modul beranda `dashboard`
--
-- DISUPERSEDE oleh 436_dashboard_rbac_tim-pengadaan_only.sql — jangan jalankan
--   ulang (akan mengembalikan grant `dashboard` ke approver).
--
-- Perubahan (historis):
--   Grant modul dashboard + action data_list & stats_summary ke grup approver
--   (selaras unit-pemohon / tim-pengadaan — skrip 378 membatasi beranda).
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten. Eksekusi setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/415_approver_grant_dashboard_rbac.sql
-- Setelah sukses: login ulang agar menu/izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text := 'approver';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, 'dashboard', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
          AND EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = 'dashboard')
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_gid, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT %L, a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'dashboard'
          AND a.action_id IN ('data_list', 'stats_summary')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_schema, v_gid
    );

    RAISE NOTICE '415: approver — modul dashboard (beranda) diberikan (schema %).', v_schema;
END $$;
