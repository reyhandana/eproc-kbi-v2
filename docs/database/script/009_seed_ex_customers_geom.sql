-- =============================================================================
-- 009 — Seed titik lokasi (geom) ex_customers — hanya kota Indonesia
-- Prasyarat: 008_alter_ex_customers_add_geometry.sql (kolom geom + PostGIS)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- 1) Kosongkan geom kota luar negeri
-- 2) Isi geom untuk kota Indonesia (termasuk yang sebelumnya kosong)
-- Offset deterministik dari id agar titik tidak saling menutupi.
-- Idempoten: aman dijalankan ulang.
-- Setelah eksekusi: restart API bila perlu
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_cleared int;
    v_updated int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.ex_customers', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.ex_customers tidak ditemukan.', v_schema;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'ex_customers'
          AND column_name = 'geom'
    ) THEN
        RAISE EXCEPTION 'Kolom %.ex_customers.geom belum ada — jalankan 008_alter_ex_customers_add_geometry.sql dulu.', v_schema;
    END IF;

    -- ── Hapus geom di luar daftar kota Indonesia ──
    EXECUTE format(
        $sql$
        UPDATE %I.ex_customers
        SET geom = NULL, updated_at = NOW()
        WHERE geom IS NOT NULL
          AND (
            city IS NULL
            OR city NOT IN (
              'Ambon', 'Balikpapan', 'Bandung', 'Banjarmasin', 'Batam', 'Bekasi',
              'Bogor', 'Cirebon', 'Denpasar', 'Depok', 'Jakarta', 'Jambi',
              'Makassar', 'Malang', 'Manado', 'Mataram', 'Medan', 'Palembang',
              'Palu', 'Pekanbaru', 'Pontianak', 'Semarang', 'Sukabumi', 'Surabaya',
              'Tangerang', 'Yogyakarta'
            )
          )
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_cleared = ROW_COUNT;

    -- ── Seed / refresh geom kota Indonesia ──
    EXECUTE format(
        $sql$
        WITH city_base(city, lat, lon) AS (
            VALUES
                ('Ambon', -3.695::float8, 128.181::float8),
                ('Balikpapan', -1.237, 116.852),
                ('Bandung', -6.917, 107.619),
                ('Banjarmasin', -3.319, 114.591),
                ('Batam', 1.045, 104.030),
                ('Bekasi', -6.238, 106.975),
                ('Bogor', -6.597, 106.799),
                ('Cirebon', -6.732, 108.552),
                ('Denpasar', -8.670, 115.212),
                ('Depok', -6.402, 106.794),
                ('Jakarta', -6.208, 106.845),
                ('Jambi', -1.610, 103.613),
                ('Makassar', -5.147, 119.432),
                ('Malang', -7.979, 112.630),
                ('Manado', 1.474, 124.842),
                ('Mataram', -8.583, 116.116),
                ('Medan', 3.595, 98.672),
                ('Palembang', -2.976, 104.775),
                ('Palu', -0.900, 119.870),
                ('Pekanbaru', 0.507, 101.448),
                ('Pontianak', -0.026, 109.342),
                ('Semarang', -6.966, 110.420),
                ('Sukabumi', -6.927, 106.930),
                ('Surabaya', -7.257, 112.752),
                ('Tangerang', -6.178, 106.630),
                ('Yogyakarta', -7.795, 110.369)
        ),
        src AS (
            SELECT
                c.id,
                b.lat,
                b.lon
            FROM %I.ex_customers c
            INNER JOIN city_base b ON b.city = c.city
        )
        UPDATE %I.ex_customers c
        SET
            geom = ST_SetSRID(
                ST_MakePoint(
                    s.lon
                        + (((c.id %% 17) - 8) * 0.012)
                        + (((c.id %% 5) - 2) * 0.004),
                    s.lat
                        + (((c.id %% 13) - 6) * 0.012)
                        + (((c.id %% 7) - 3) * 0.004)
                ),
                4326
            ),
            updated_at = NOW()
        FROM src s
        WHERE c.id = s.id
        $sql$,
        v_schema,
        v_schema
    );

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RAISE NOTICE 'Seed geom Indonesia di schema %: % luar negeri dikosongkan, % kota Indonesia diisi/diperbarui.',
        v_schema, v_cleared, v_updated;
END $$;
