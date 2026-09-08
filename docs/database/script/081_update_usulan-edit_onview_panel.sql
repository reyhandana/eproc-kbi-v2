-- =============================================================================
-- 081 — usulan-edit: onview modal → panel (tab, bukan dialog)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (proyek ini: eproc)
-- Prasyarat: 080_insert_usulan-edit_usulan-view_modules.sql
-- Idempoten: UPDATE hanya jika module_id ada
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
            onview = 'panel',
            description = 'Wizard buat dan ubah usulan pengadaan — dibuka sebagai panel dari daftar atau profil.',
            meta = NULL,
            updated_at = NOW()
        WHERE module_id = 'usulan-edit'
        $sql$,
        v_schema
    );

    RAISE NOTICE 'usulan-edit onview=panel di schema %.', v_schema;
END $$;
