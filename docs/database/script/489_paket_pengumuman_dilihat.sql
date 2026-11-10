-- =============================================================================
-- 489 — Penghitung tayang publikasi
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 164 (paket_pengumuman)
-- Perubahan:
--   paket_pengumuman.pengumuman_dilihat  jumlah dibuka detail (portal publik + penyedia masuk)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   bash script/run-pg-sql.sh docs/database/script/489_paket_pengumuman_dilihat.sql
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
    IF to_regclass(format('%I.paket_pengumuman', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket_pengumuman tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        'ALTER TABLE %I.paket_pengumuman ADD COLUMN IF NOT EXISTS pengumuman_dilihat integer NOT NULL DEFAULT 0',
        v_schema
    );

    RAISE NOTICE '489: pengumuman_dilihat siap (schema %).', v_schema;
END $$;
