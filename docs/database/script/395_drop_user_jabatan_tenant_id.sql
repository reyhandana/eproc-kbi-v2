-- =============================================================================
-- 395 — Hapus kolom tenant_id dari user_jabatan
--
-- Konteks actor = user_jabatan_id (+ instansi_id / organisasi_id / jabatan_id).
-- Tenant konfigurasi MD/WME (bila masih diperlukan) diambil dari
-- organisasi.tenant_id / instansi.tenant_id — bukan dari penempatan jabatan.
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090 (user_jabatan)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/395_drop_user_jabatan_tenant_id.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel regclass;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    v_rel := to_regclass(format('%I.user_jabatan', v_schema));
    IF v_rel IS NULL THEN
        RAISE EXCEPTION 'Tabel user_jabatan belum ada.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema
           AND table_name = 'user_jabatan'
           AND column_name = 'tenant_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.user_jabatan DROP COLUMN tenant_id', v_schema);
        RAISE NOTICE '395: kolom user_jabatan.tenant_id dihapus (schema %).', v_schema;
    ELSE
        RAISE NOTICE '395: user_jabatan.tenant_id sudah tidak ada (schema %).', v_schema;
    END IF;
END $$;
