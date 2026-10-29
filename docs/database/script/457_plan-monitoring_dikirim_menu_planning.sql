-- =============================================================================
-- 457 — plan-monitoring: menu Planning + deskripsi (hanya RUP dikirim)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/457_plan-monitoring_dikirim_menu_planning.sql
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
    PERFORM set_config('search_path', v_schema || ',public', true);

    UPDATE fw_modules
    SET
        menu = '008;Planning;ti ti-calendar/',
        sort_order = 121,
        description = 'Pantau paket RUP yang sudah dikirim di seluruh instansi — filter, ringkasan, dan detail read-only untuk tim pengadaan.',
        updated_at = NOW()
    WHERE module_id = 'plan-monitoring';

    RAISE NOTICE '457: plan-monitoring → section Planning (sort 121).';
END $$;
