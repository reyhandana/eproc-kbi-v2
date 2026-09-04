-- =============================================================================
-- 012 — Tambah kolom slug pada fw_modules (opaque ID untuk URL dispatcher)
--
-- Tujuan: POST /api/m/{slug|module_id}/… — slug UUID stabil, sekali generate.
-- module_id tetap PK (folder, RBAC, FK).
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Idempoten: ADD COLUMN IF NOT EXISTS + backfill hanya baris kosong + index/unique
-- Setelah eksekusi: restart API bila perlu; client boot ulang untuk dapat slug
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    -- ── Kolom slug (UUID tanpa hyphen, 32 hex) ──
    EXECUTE format(
        $sql$
        ALTER TABLE %I.fw_modules
          ADD COLUMN IF NOT EXISTS slug varchar(64) NULL
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.fw_modules.slug IS
          'Opaque public ID untuk path dispatcher API; stabil (tidak di-rotate). Bukan pengganti module_id.'
        $sql$,
        v_schema
    );

    -- ── Backfill baris tanpa slug ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
           SET slug = replace(gen_random_uuid()::text, '-', '')
         WHERE slug IS NULL OR btrim(slug) = ''
        $sql$,
        v_schema
    );

    -- ── Default untuk INSERT lama tanpa kolom slug ──
    EXECUTE format(
        $sql$
        ALTER TABLE %I.fw_modules
          ALTER COLUMN slug SET DEFAULT replace(gen_random_uuid()::text, '-', '')
        $sql$,
        v_schema
    );

    -- ── NOT NULL setelah backfill ──
    EXECUTE format(
        $sql$
        ALTER TABLE %I.fw_modules
          ALTER COLUMN slug SET NOT NULL
        $sql$,
        v_schema
    );

    -- ── Unique index ──
    EXECUTE format(
        $sql$
        CREATE UNIQUE INDEX IF NOT EXISTS fw_modules_slug_uidx
          ON %I.fw_modules (slug)
        $sql$,
        v_schema
    );
END $$;
