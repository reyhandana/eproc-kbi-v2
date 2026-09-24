-- =============================================================================
-- 112 — Pindah menu: Pre Procurement / Vendor Management / Konfigurasi
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Pre Procurement : rencana (RUP), usulan
-- Vendor Management : vendor, customer (Mitra)
-- Konfigurasi       : config-engine (selaras folder konfigurasi-tampilan)
--
-- Idempoten: UPDATE by module_id
-- Eksekusi:
--   ./script/run-pg-sql.sh docs/database/script/112_update_menu_pre_procurement_vendor.sql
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
        SET
            menu = '011;Pre Procurement;ti ti-clipboard/',
            updated_at = NOW()
        WHERE module_id IN ('rencana', 'usulan')
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET
            menu = '012;Vendor Management;ti ti-users/',
            updated_at = NOW()
        WHERE module_id IN ('vendor', 'customer')
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET
            menu = 'Konfigurasi',
            updated_at = NOW()
        WHERE module_id = 'config-engine'
        $sql$,
        v_schema
    );

    RAISE NOTICE '112: menu Pre Procurement / Vendor Management / Konfigurasi diperbarui di schema %.', v_schema;
END $$;
