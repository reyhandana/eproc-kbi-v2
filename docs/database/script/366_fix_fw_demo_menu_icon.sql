-- =============================================================================
-- 366 — Perbaiki ikon menu modul fw-demo
--
-- Ikon lama `ti ti-user-scan` tidak ada di subset Tabler (tabler-icons-fw.css),
-- sehingga kosong di sidebar. Ganti ke `ti ti-user-cog` (sudah di subset).
--
-- Schema: DB_PG_SCHEMA (apps/api/.env), biasanya eproc
--   ./script/run-pg-sql.sh docs/database/script/366_fix_fw_demo_menu_icon.sql
-- Setelah eksekusi: login ulang (boot menu).
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET icon = 'ti ti-user-cog',
            updated_at = NOW()
        WHERE module_id = 'fw-demo'
          AND (icon IS DISTINCT FROM 'ti ti-user-cog')
        $sql$,
        v_schema
    );

    RAISE NOTICE '366: fw-demo icon → ti ti-user-cog di schema %.', v_schema;
END $$;
