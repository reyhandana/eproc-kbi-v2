-- =============================================================================
-- 113 — Perbaiki ikon menu yang tidak ada di subset Tabler webfont
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Masalah: icon di fw_modules ada, tapi kelas ti-* tidak ada di tabler-icons-fw.css
--          → sidebar tampil tanpa ikon (ruang kosong).
--
-- tender   : ti-speakerphone → ti-volume
-- bidding  : ti-gavel        → ti-hammer
-- evaluasi : ti-clipboard-check → ti-clipboard
-- cbt-demo : ti-flask        → ti-code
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
        UPDATE %I.fw_modules SET icon = v.icon, updated_at = NOW()
        FROM (
            VALUES
                ('tender', 'ti ti-volume'),
                ('bidding', 'ti ti-hammer'),
                ('evaluasi', 'ti ti-clipboard'),
                ('cbt-demo-modul', 'ti ti-code')
        ) AS v(module_id, icon)
        WHERE fw_modules.module_id = v.module_id
        $sql$,
        v_schema
    );

    RAISE NOTICE '113: ikon menu tender/bidding/evaluasi/cbt-demo diperbaiki di schema %.', v_schema;
END $$;
