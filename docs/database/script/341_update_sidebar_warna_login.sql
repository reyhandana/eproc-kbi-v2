-- =============================================================================
-- 341 — Samakan warna sidebar dengan tema halaman login (panel kiri)
--
-- Gradasi 135° #041b3e → #075bad, teks/ikon terang, indikator aksen #45eedc.
-- Hanya kunci warna sidebar di fw_meta. Lebar, bayangan, dan bentuk ikon tetap.
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten. Setelah sukses: muat ulang aplikasi agar boot membaca fw_meta.
--   bash script/run-pg-sql.sh docs/database/script/341_update_sidebar_warna_login.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        UPDATE %1$I.fw_meta AS m
        SET meta_value = v.meta_value,
            tgl_update = NOW()
        FROM (VALUES
            ('ui-sidebar-bg-mode', 'gradient'),
            ('ui-sidebar-bg', '#041b3e'),
            ('ui-sidebar-bg-end', '#075bad'),
            ('ui-sidebar-bg-angle', '135'),
            ('ui-sidebar-text', '#e2f5ff'),
            ('ui-sidebar-text-muted', '#bdd5eb'),
            ('ui-sidebar-icon', '#9ec4e0'),
            ('ui-sidebar-icon-active', '#45eedc'),
            ('ui-sidebar-hover', '#0a3d78'),
            ('ui-sidebar-active-bg', '#0c4e96'),
            ('ui-sidebar-active-text', '#ffffff'),
            ('ui-sidebar-active-indicator', '#45eedc'),
            ('ui-sidebar-border', '#0a4a86')
        ) AS v(meta_key, meta_value)
        WHERE m.meta_key = v.meta_key
    $sql$, v_schema);
END $$;
