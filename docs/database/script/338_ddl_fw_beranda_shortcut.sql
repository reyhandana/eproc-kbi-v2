-- =============================================================================
-- 338 — Tabel shortcut beranda (Konfigurasi Tampilan)
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: CREATE IF NOT EXISTS.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/338_ddl_fw_beranda_shortcut.sql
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
        CREATE TABLE IF NOT EXISTS %1$I.fw_beranda_shortcut (
            shortcut_id     bigserial PRIMARY KEY,
            shortcut_jenis  varchar(16) NOT NULL DEFAULT 'module',
            shortcut_name   varchar(120) NOT NULL,
            shortcut_icon   varchar(120) NULL,
            shortcut_color  varchar(32) NULL,
            shortcut_data   text NULL,
            module_id       varchar(100) NULL,
            sort_order      integer NOT NULL DEFAULT 0,
            active          smallint NOT NULL DEFAULT 1,
            created_by      varchar(50) NULL,
            updated_by      varchar(50) NULL,
            created_at      timestamptz NOT NULL DEFAULT NOW(),
            updated_at      timestamptz NOT NULL DEFAULT NOW(),
            CONSTRAINT fw_beranda_shortcut_jenis_chk CHECK (shortcut_jenis IN ('module', 'link'))
        )
    $sql$, v_schema);

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS fw_beranda_shortcut_sort_idx ON %I.fw_beranda_shortcut (active, sort_order, shortcut_id)',
        v_schema
    );
END $$;
