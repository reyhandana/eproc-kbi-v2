-- =============================================================================
-- 100 — Pindah menu struktur organisasi ke folder Master Data
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 091–093, 098–099 (modul sudah terdaftar)
-- Menu sama dengan split master-data (077): folder "Master Data"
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
            menu = 'Master Data',
            sort_order = CASE module_id
                WHEN 'master-level-instansi' THEN 126
                WHEN 'master-level' THEN 127
                WHEN 'master-instansi' THEN 128
                WHEN 'master-organisasi' THEN 129
                WHEN 'master-user-instansi' THEN 130
                ELSE sort_order
            END,
            updated_at = NOW()
        WHERE module_id IN (
            'master-level-instansi',
            'master-level',
            'master-instansi',
            'master-organisasi',
            'master-user-instansi'
        )
        $sql$,
        v_schema
    );

    RAISE NOTICE 'Menu struktur organisasi dipindah ke folder Master Data di schema %.', v_schema;
END $$;
