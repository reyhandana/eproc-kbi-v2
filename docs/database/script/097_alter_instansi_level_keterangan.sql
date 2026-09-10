-- =============================================================================
-- 097 — instansi_level.instansi_level_keterangan (port eoffice keterangan)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090, 095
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
    IF to_regclass(format('%I.instansi_level', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.instansi_level tidak ditemukan. Jalankan 090 dulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        ALTER TABLE %I.instansi_level
        ADD COLUMN IF NOT EXISTS instansi_level_keterangan VARCHAR(255) NULL
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.instansi_level.instansi_level_keterangan IS
            'Keterangan katalog level instansi (eoffice: keterangan).' $sql$,
        v_schema
    );

    RAISE NOTICE 'Kolom instansi_level_keterangan siap di schema %.', v_schema;
END $$;
