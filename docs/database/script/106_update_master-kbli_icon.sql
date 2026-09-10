-- =============================================================================
-- 106 — Perbaiki ikon menu master-kbli (subset Tabler)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- ti ti-th-large tidak ada di tabler-icons-fw.css → ganti ti ti-layout-grid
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
        SET icon = 'ti ti-layout-grid', updated_at = NOW()
        WHERE module_id = 'master-kbli'
          AND (icon IS NULL OR icon = 'ti ti-th-large' OR icon LIKE 'ti ti-th-large|%%')
        $sql$,
        v_schema
    );

    RAISE NOTICE 'Ikon master-kbli → ti ti-layout-grid di schema %.', v_schema;
END $$;
