-- =============================================================================
-- 214 — Urutan menu: Paket Pekerjaan di bawah Penunjukan Langsung
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Urutan Procurement (building):
--   14 paket (Semua Pengadaan)
--   15 paket-tender
--   16 paket-tender-terbatas
--   17 paket-penunjukan
--   18 paket-pekerjaan   ← skrip ini
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/214_menu_paket-pekerjaan_setelah_penunjukan.sql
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

    EXECUTE format(
        'UPDATE %I.fw_modules SET sort_order = 18, updated_at = NOW() WHERE module_id = %L',
        v_schema, 'paket-pekerjaan'
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '214: paket-pekerjaan sort_order=18 (% rows).', v_n;
END $$;
