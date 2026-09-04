-- =============================================================================
-- 004 — Tambah kolom color pada fw_groups (warna tag label group)
-- Modul terkait: user-group-management
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Idempoten: ADD COLUMN IF NOT EXISTS + UPDATE hanya baris tanpa warna
-- Setelah eksekusi: restart API bila perlu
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

    -- ── Kolom warna tag (#RRGGBB) ──
    EXECUTE format(
        $sql$
        ALTER TABLE %I.fw_groups
          ADD COLUMN IF NOT EXISTS color varchar(32) NULL
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.fw_groups.color IS 'Warna tag UI (#RRGGBB); dipakai label group di tabel pengguna'
        $sql$,
        v_schema
    );

    -- ── Seed warna default untuk group yang belum punya ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups g
        SET color = (
            ARRAY[
              '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#059669',
              '#0891b2', '#4f46e5', '#c026d3', '#ca8a04', '#0d9488'
            ]
        )[1 + ((ABS(COALESCE(g.id, 0)) %% 10)::int)]
        WHERE g.color IS NULL OR btrim(g.color) = ''
        $sql$,
        v_schema
    );
END $$;
