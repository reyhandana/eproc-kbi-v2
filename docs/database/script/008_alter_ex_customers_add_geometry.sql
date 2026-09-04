-- =============================================================================
-- 008 — Tambah kolom geom (titik lokasi company) pada ex_customers
-- Tabel: ex_customers (sample / acuan UI)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Prasyarat: ekstensi PostGIS (biasanya di schema public)
-- Isi nanti: koordinat titik lokasi perusahaan (lon/lat, SRID 4326)
-- Idempoten: CREATE EXTENSION / ADD COLUMN / INDEX IF NOT EXISTS
-- Setelah eksekusi: restart API bila perlu
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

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

    IF to_regclass(format('%I.ex_customers', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.ex_customers tidak ditemukan.', v_schema;
    END IF;

    -- ── Titik lokasi company (nullable; diisi kemudian) ──
    EXECUTE format(
        $sql$
        ALTER TABLE %I.ex_customers
          ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326) NULL
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.ex_customers.geom IS
            'Titik lokasi company (lon/lat WGS84, SRID 4326); diisi via ST_SetSRID(ST_MakePoint(lon, lat), 4326) atau GeoJSON Point'
        $sql$,
        v_schema
    );

    -- ── Index spasial untuk query jarak / bbox ──
    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_ex_customers_geom
            ON %I.ex_customers USING GIST (geom)
        $sql$,
        v_schema
    );
END $$;
