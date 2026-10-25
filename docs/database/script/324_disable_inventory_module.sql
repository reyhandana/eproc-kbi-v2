-- =============================================================================
-- 324 — Nonaktifkan sementara modul inventory
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default eproc)
--
-- Mengatur fw_modules.inventory → active = 0, onmenu = 0
-- agar hilang dari menu/boot. Kode & RBAC tetap ada; aktifkan lagi dengan
-- SET active = 1, onmenu = 1.
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/324_disable_inventory_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET active = 0, onmenu = 0, updated_at = NOW()
        WHERE module_id = 'inventory'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ SELECT COUNT(*) FROM %I.fw_modules WHERE module_id = 'inventory' AND active = 0 AND onmenu = 0 $sql$,
        v_schema
    ) INTO v_n;

    IF v_n = 0 THEN
        RAISE NOTICE 'Modul inventory tidak ditemukan di schema % (skip).', v_schema;
    ELSE
        RAISE NOTICE 'Modul inventory dinonaktifkan (active=0, onmenu=0) di schema %.', v_schema;
    END IF;
END $$;
