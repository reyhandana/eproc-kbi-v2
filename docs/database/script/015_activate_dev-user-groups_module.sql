-- =============================================================================
-- 015 — Aktifkan modul dev-user-groups di menu (picklist First Load group)
-- Modul legacy sering nonaktif (active=0, onmenu=0) sementara UI baru ada di
-- user-group-management / dev-user-group-management.
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Dev lokal proyek ini : fw26v2 (samakan v_schema_default)
--
-- Idempoten: UPDATE hanya bila masih nonaktif / tidak di menu
-- Setelah eksekusi: refresh boot / login ulang
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET active = 1,
            onmenu = 1,
            updated_at = NOW()
        WHERE module_id = 'dev-user-groups'
          AND (COALESCE(active, 0) <> 1 OR COALESCE(onmenu, 0) <> 1)
        $sql$,
        v_schema
    );
END $$;
