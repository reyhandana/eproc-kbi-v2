-- =============================================================================
-- 072 — DDL domain: tabel customer (Plan 18 Fase 3)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- Produces: customer (mitra/pelanggan non-vendor)
-- Tidak menulis / tidak FK ke vendor.
--
-- Prasyarat: schema + fw_users
-- Idempoten: CREATE IF NOT EXISTS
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
    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.customer (
            customer_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id       UUID NOT NULL,
            customer_nama   VARCHAR(255) NOT NULL,
            customer_alamat TEXT NULL,
            customer_kontak VARCHAR(255) NULL,
            created_by      VARCHAR(50) NULL,
            updated_by      VARCHAR(50) NULL,
            created_at      TIMESTAMPTZ NULL DEFAULT now(),
            updated_at      TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_customer PRIMARY KEY (customer_id)
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS ix_customer_tenant
            ON %I.customer (tenant_id, customer_nama)
        $sql$,
        v_schema
    );

    RAISE NOTICE 'Tabel customer dibuat di schema %.', v_schema;
END $$;
