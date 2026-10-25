-- =============================================================================
-- 275 — Section Contract Management di atas Vendor Management
--
-- Sebelum: 012 Vendor Management → 013 Contract Management → 014 Inventory
-- Sesudah: 012 Contract Management → 013 Vendor Management → 014 Inventory
--
-- Schema: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Idempoten:
--   ./script/run-pg-sql.sh docs/database/script/275_menu_contract_above_vendor.sql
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

    -- Contract Management → 012 (di atas Vendor)
    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET menu = '012;Contract Management;ti ti-file-text/',
            updated_at = NOW()
        WHERE menu LIKE '013;Contract Management;%%'
           OR (module_id = 'kontrak' AND menu LIKE '%%Contract Management%%')
    $sql$, v_schema);

    -- Vendor Management → 013 (di bawah Contract)
    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET menu = '013;Vendor Management;ti ti-users/',
            updated_at = NOW()
        WHERE menu LIKE '012;Vendor Management;%%'
           OR menu LIKE '013;Vendor Management;%%'
    $sql$, v_schema);

    -- Pastikan kontrak tetap 012 bila sempat ikut ter-update salah (idempoten ulang)
    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET menu = '012;Contract Management;ti ti-file-text/',
            updated_at = NOW()
        WHERE module_id = 'kontrak'
    $sql$, v_schema);

    RAISE NOTICE '275: Contract Management (012) di atas Vendor Management (013) di schema %.', v_schema;
END $$;
