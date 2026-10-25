-- =============================================================================
-- 323 — Ikon menu dashboard-permintaan (subset Tabler FW)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Masalah: icon 'ti ti-file-description' tidak ada di tabler-icons-fw.css
--          → ikon kosong di sidebar.
-- Perbaikan: 'ti ti-file-text' (ada di subset).
--
-- Agent tidak menjalankan tanpa konfirmasi (rule 23).
--   ./script/run-pg-sql.sh docs/database/script/323_fix_dashboard-permintaan_icon.sql
-- Setelah sukses: login ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET icon = 'ti ti-file-text',
            updated_at = NOW()
        WHERE module_id = 'dashboard-permintaan'
        $sql$,
        v_schema
    );

    RAISE NOTICE '323: icon dashboard-permintaan → ti ti-file-text di schema %.', v_schema;
END $$;
