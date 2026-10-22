-- =============================================================================
-- 243 — stage-pengumuman: urutan menu paling atas + ikon megaphone
--
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
-- - sort_order → 10 (di bawah sibling stage lain yang sort_order 16)
-- - icon → pi pi-megaphone (ikon pengumuman di UI; ti-speakerphone tidak ada di subset Tabler)
--
--   ./script/run-pg-sql.sh docs/database/script/243_stage-pengumuman_menu_top_icon.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET sort_order = 10,
            icon = 'pi pi-megaphone',
            updated_at = NOW()
        WHERE module_id = 'stage-pengumuman'
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    IF v_n = 0 THEN
        RAISE NOTICE '243: stage-pengumuman tidak ditemukan (schema %).', v_schema;
    ELSE
        RAISE NOTICE '243: stage-pengumuman sort_order=10, icon=pi pi-megaphone (schema %).', v_schema;
    END IF;
END $$;
