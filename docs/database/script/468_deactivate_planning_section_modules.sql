-- =============================================================================
-- 468 — Nonaktifkan semua modul di section menu Planning (008)
--
-- Target PostgreSQL (DB_PG_SCHEMA dari apps/api/.env):
--   host     : 127.0.0.1
--   database : integra_app
--   schema   : eproc
--
-- Langkah:
--   1. plan-approval → menu section Planning (008), sort_order 123
--   2. Semua modul menu '008;Planning%' → active = 0 (termasuk plan-approval)
--
-- Modul terdampak: plan-rkap, plan, plan-edit, plan-monitoring, plan-view, plan-approval
--
-- Aktifkan lagi: UPDATE eproc.fw_modules SET active = 1 WHERE module_id IN (...);
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/468_deactivate_planning_section_modules.sql
-- Setelah sukses: login ulang agar sidebar/boot modul terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel fw_modules pada schema % belum tersedia.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '008;Planning;ti ti-calendar/',
            sort_order = 123,
            updated_at = NOW()
        WHERE module_id = 'plan-approval'
          AND (
              menu IS DISTINCT FROM '008;Planning;ti ti-calendar/'
              OR sort_order IS DISTINCT FROM 123
          )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET active = 0,
            updated_at = NOW()
        WHERE menu LIKE '008;Planning%%'
          AND active <> 0
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    RAISE NOTICE '468: plan-approval dipindah ke Planning; % modul Planning dinonaktifkan (active=0).', v_n;
END $$;
