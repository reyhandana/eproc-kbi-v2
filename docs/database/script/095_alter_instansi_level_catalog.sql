-- =============================================================================
-- 095 — instansi_level sebagai katalog (instansi_id opsional)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090 (tabel instansi_level)
-- Pola eoffice str_level_instansi: baris katalog tanpa pemilik instansi
-- Eksekusi manual user — jangan dijalankan oleh agent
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
        RAISE EXCEPTION 'Tabel %.instansi_level tidak ditemukan. Jalankan skrip 090 terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format(
        'ALTER TABLE %I.instansi_level ALTER COLUMN instansi_id DROP NOT NULL',
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.instansi_level.instansi_id IS
            'Opsional; NULL = katalog tier (Pusat/Regional/Cabang) bersama tenant.' $sql$,
        v_schema
    );

    RAISE NOTICE 'instansi_level.instansi_id boleh NULL (katalog) di schema %.', v_schema;
END $$;
