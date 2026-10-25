-- =============================================================================
-- 308 — Beranda penyedia + cabut pintu lama
--
-- Schema: DB_PG_SCHEMA (v_schema_default: eproc)
-- - first_load grup vendor → vendor-dashboard
-- - menu penyedia-data disembunyikan (onmenu=0)
-- - cabut grant grup vendor pada vendor-edit (staf tetap)
-- dashboard-vendor tidak dipindah (tetap dashboard pengadaan).
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/308_vendor_portal_menu_dan_first_load.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        UPDATE %I.fw_groups
        SET meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'vendor-dashboard'),
            updated_at = NOW()
        WHERE group_id = 'vendor'
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET onmenu = 0, updated_at = NOW()
        WHERE module_id = 'penyedia-data'
    $sql$, v_schema);

    EXECUTE format($sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE group_id = 'vendor' AND module_id = 'vendor-edit'
    $sql$, v_schema);

    EXECUTE format($sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE group_id = 'vendor' AND module_id = 'vendor-edit'
    $sql$, v_schema);
END $$;
