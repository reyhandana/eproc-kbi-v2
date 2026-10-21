-- =============================================================================
-- 200 — Preferensi pengadaan: perluas request_vendor + flag punya calon vendor
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- - request.request_punya_calon_vendor (boolean): unit menyatakan punya calon vendor
-- - request_vendor: vendor_id nullable; nama/status/estimasi/quotation/alasan/urutan
-- - UNIQUE (request_id, vendor_id) diganti partial unique (hanya bila vendor_id terisi)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/200_alter_request_vendor_preferensi.sql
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
    PERFORM set_config('search_path', v_schema, true);

    IF to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.request tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.request_vendor', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.request_vendor tidak ditemukan.', v_schema;
    END IF;

    -- ── Flag di header request ──
    EXECUTE format(
        'ALTER TABLE %I.request ADD COLUMN IF NOT EXISTS request_punya_calon_vendor boolean NULL',
        v_schema
    );
    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.request.request_punya_calon_vendor IS
          'Preferensi unit: true = punya calon vendor usulan; false/null = tidak / belum diisi.'
        $sql$,
        v_schema
    );

    -- ── Lepas UNIQUE lama (request_id, vendor_id) agar vendor baru (vendor_id NULL) boleh ──
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'uq_request_vendor_request_vendor'
          AND conrelid = format('%I.request_vendor', v_schema)::regclass
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.request_vendor DROP CONSTRAINT uq_request_vendor_request_vendor',
            v_schema
        );
    END IF;

    -- vendor_id boleh kosong untuk calon vendor baru (belum terdaftar)
    EXECUTE format(
        'ALTER TABLE %I.request_vendor ALTER COLUMN vendor_id DROP NOT NULL',
        v_schema
    );

    EXECUTE format(
        'ALTER TABLE %I.request_vendor ADD COLUMN IF NOT EXISTS request_vendor_nama varchar(255) NULL',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.request_vendor ADD COLUMN IF NOT EXISTS request_vendor_status varchar(32) NULL',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.request_vendor ADD COLUMN IF NOT EXISTS request_vendor_estimasi_harga numeric(18,2) NULL',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.request_vendor ADD COLUMN IF NOT EXISTS request_vendor_quotation_url text NULL',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.request_vendor ADD COLUMN IF NOT EXISTS request_vendor_quotation_nama varchar(255) NULL',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.request_vendor ADD COLUMN IF NOT EXISTS request_vendor_alasan text NULL',
        v_schema
    );
    EXECUTE format(
        'ALTER TABLE %I.request_vendor ADD COLUMN IF NOT EXISTS request_vendor_urutan integer NULL',
        v_schema
    );

    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.request_vendor.request_vendor_status IS
          'terdaftar | baru — status usulan calon vendor dari unit.'
        $sql$,
        v_schema
    );

    -- Partial unique: satu vendor terdaftar tidak boleh dobel per request
    EXECUTE format(
        $sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uq_request_vendor_request_vendor_id
            ON %I.request_vendor (request_id, vendor_id)
            WHERE vendor_id IS NOT NULL
        $sql$,
        v_schema
    );

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_request_vendor_request_urut ON %I.request_vendor (request_id, request_vendor_urutan)',
        v_schema
    );

    RAISE NOTICE '200: preferensi request_vendor + request_punya_calon_vendor siap (schema %).', v_schema;
END $$;
