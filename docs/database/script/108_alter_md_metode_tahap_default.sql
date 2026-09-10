-- =============================================================================
-- 108 — md_metode_tahap.metode_tahap_default: ikut otomatis saat buat pengadaan
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 076 (md_metode_tahap)
--
-- true  = tahap muncul otomatis saat membentuk paket dari metode ini
-- false = tahap tetap di katalog pemetaan (bisa ditambah manual) tetapi tidak
--         di-materialisasi otomatis ke paket_tahap
--
-- Default true agar data lama tetap berperilaku seperti sebelumnya.
--
-- Eksekusi manual user — jangan dijalankan oleh agent
--   ./script/run-pg-sql.sh docs/database/script/108_alter_md_metode_tahap_default.sql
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

    IF to_regclass(format('%I.md_metode_tahap', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_metode_tahap tidak ditemukan. Jalankan 076 terlebih dahulu.', v_schema;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'md_metode_tahap'
          AND column_name = 'metode_tahap_default'
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_metode_tahap ADD COLUMN metode_tahap_default BOOLEAN NOT NULL DEFAULT true',
            v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.md_metode_tahap.metode_tahap_default IS
            'Jika true, tahap ikut otomatis saat membentuk pengadaan/paket dari metode ini' $sql$,
        v_schema
    );

    RAISE NOTICE '108: md_metode_tahap.metode_tahap_default siap di schema %.', v_schema;
END $$;
