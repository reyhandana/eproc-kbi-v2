-- =============================================================================
-- 129 — Judul & subjudul halaman modul plan (RUP) dari metadata fw_modules
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 037/116 (modul plan terdaftar)
--
-- Header halaman membaca fw_modules.name / description (rule 21), jadi teks halaman diatur di sini:
--   name        : Rencana Umum Pengadaan (RUP)
--   description : Kelola paket pengadaan, pagu, jadwal, dan status persetujuan.
--
-- Idempoten (UPDATE deterministik). Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/129_update_plan_module_title.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_count int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET name = 'Rencana Umum Pengadaan (RUP)',
            description = 'Kelola paket pengadaan, pagu, jadwal, dan status persetujuan.',
            updated_at = NOW()
        WHERE module_id = 'plan'
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_count = ROW_COUNT;
    IF v_count = 0 THEN
        RAISE EXCEPTION 'Modul plan belum terdaftar di schema %.', v_schema;
    END IF;

    RAISE NOTICE '129: judul modul plan diperbarui (schema %).', v_schema;
END $$;
