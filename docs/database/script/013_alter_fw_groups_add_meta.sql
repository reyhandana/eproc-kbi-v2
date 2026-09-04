-- =============================================================================
-- 013 — Tambah kolom meta (jsonb) pada fw_groups
-- Modul terkait: dev-user-groups, boot SPA (first_load_module)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Isi meta contoh: {"first_load_module": "dashboard"}
-- Idempoten: ADD COLUMN IF NOT EXISTS
-- Setelah eksekusi: restart API bila perlu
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
        ALTER TABLE %I.fw_groups
          ADD COLUMN IF NOT EXISTS meta jsonb NULL
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.fw_groups.meta IS 'Metadata grup (JSON), mis. first_load_module = module_id modul yang dibuka otomatis setelah login/boot'
        $sql$,
        v_schema
    );
END $$;
