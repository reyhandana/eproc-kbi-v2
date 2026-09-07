-- =============================================================================
-- 070 — DDL domain: tabel inventory (Plan 17 Fase 3)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- Produces: inventory, inventory_permintaan, inventory_mutasi
-- Tidak ada FK ke paket / vendor.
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
        CREATE TABLE IF NOT EXISTS %I.inventory (
            inventory_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id        UUID NOT NULL,
            inventory_nama   VARCHAR(255) NOT NULL,
            inventory_tipe   VARCHAR(64) NOT NULL DEFAULT 'barang',
            inventory_stok   NUMERIC(18,4) NOT NULL DEFAULT 0,
            inventory_satuan VARCHAR(32) NULL,
            created_by       VARCHAR(50) NULL,
            updated_by       VARCHAR(50) NULL,
            created_at       TIMESTAMPTZ NULL DEFAULT now(),
            updated_at       TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_inventory PRIMARY KEY (inventory_id),
            CONSTRAINT ck_inventory_stok_nonneg CHECK (inventory_stok >= 0)
        )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS ix_inventory_tenant
            ON %I.inventory (tenant_id, inventory_nama)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.inventory_permintaan (
            inventory_permintaan_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            inventory_id                UUID NOT NULL,
            tenant_id                   UUID NOT NULL,
            inventory_permintaan_qty    NUMERIC(18,4) NOT NULL,
            inventory_permintaan_status VARCHAR(32) NOT NULL DEFAULT 'draft',
            inventory_permintaan_catatan TEXT NULL,
            created_by                  VARCHAR(50) NULL,
            updated_by                  VARCHAR(50) NULL,
            created_at                  TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                  TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_inventory_permintaan PRIMARY KEY (inventory_permintaan_id),
            CONSTRAINT ck_inventory_permintaan_qty CHECK (inventory_permintaan_qty > 0),
            CONSTRAINT ck_inventory_permintaan_status CHECK (
                inventory_permintaan_status IN ('draft', 'diajukan', 'disetujui', 'ditolak')
            ),
            CONSTRAINT fk_inventory_permintaan_item
                FOREIGN KEY (inventory_id) REFERENCES %I.inventory (inventory_id)
        )
        $sql$,
        v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS ix_inventory_permintaan_tenant
            ON %I.inventory_permintaan (tenant_id, inventory_permintaan_status)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.inventory_mutasi (
            inventory_mutasi_id      UUID NOT NULL DEFAULT gen_random_uuid(),
            inventory_id             UUID NOT NULL,
            tenant_id                UUID NOT NULL,
            inventory_mutasi_tipe    VARCHAR(16) NOT NULL,
            inventory_mutasi_qty     NUMERIC(18,4) NOT NULL,
            inventory_mutasi_catatan TEXT NULL,
            inventory_permintaan_id  UUID NULL,
            created_by               VARCHAR(50) NULL,
            created_at               TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_inventory_mutasi PRIMARY KEY (inventory_mutasi_id),
            CONSTRAINT ck_inventory_mutasi_tipe CHECK (
                inventory_mutasi_tipe IN ('masuk', 'keluar', 'opname')
            ),
            CONSTRAINT ck_inventory_mutasi_qty CHECK (inventory_mutasi_qty >= 0),
            CONSTRAINT fk_inventory_mutasi_item
                FOREIGN KEY (inventory_id) REFERENCES %I.inventory (inventory_id)
        )
        $sql$,
        v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS ix_inventory_mutasi_tenant
            ON %I.inventory_mutasi (tenant_id, inventory_id, created_at DESC)
        $sql$,
        v_schema
    );

    RAISE NOTICE 'Tabel inventory dibuat di schema %.', v_schema;
END $$;
