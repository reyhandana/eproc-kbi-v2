-- =============================================================================
-- 264 — Kerahasiaan Bidding: tersegel | terbuka (default metode + override paket)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 263 (bidding_pengaturan)
--
-- Kolom bidding_pengaturan_kerahasiaan:
--   tersegel — isi tersembunyi sampai pembukaan
--   terbuka  — isi terlihat saat submit; revisi sampai deadline (alur C)
--
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/264_bidding_pengaturan_kerahasiaan.sql
-- Setelah sukses: restart API.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tbl regclass;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    v_tbl := to_regclass(format('%I.bidding_pengaturan', v_schema));
    IF v_tbl IS NULL THEN
        RAISE EXCEPTION 'Tabel %.bidding_pengaturan belum ada — jalankan skrip 263 dulu.', v_schema;
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM information_schema.columns
         WHERE table_schema = v_schema
           AND table_name = 'bidding_pengaturan'
           AND column_name = 'bidding_pengaturan_kerahasiaan'
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.bidding_pengaturan
               ADD COLUMN bidding_pengaturan_kerahasiaan VARCHAR(16) NOT NULL DEFAULT %L',
            v_schema,
            'tersegel'
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'chk_bidding_pengaturan_kerahasiaan'
           AND conrelid = v_tbl
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.bidding_pengaturan
                ADD CONSTRAINT chk_bidding_pengaturan_kerahasiaan
                CHECK (bidding_pengaturan_kerahasiaan IN (%L, %L))',
            v_schema,
            'tersegel',
            'terbuka'
        );
    END IF;
END $$;
