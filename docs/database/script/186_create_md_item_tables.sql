-- =============================================================================
-- 186 — DDL katalog master item (md_item) per tenant
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default: eproc)
-- Prasyarat: fw_users
-- Eksekusi manual: ./script/run-pg-sql.sh docs/database/script/186_create_md_item_tables.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel oid;
    v_instansi uuid;
    v_actor text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.md_item (
            item_id              UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            item_kode            VARCHAR(64) NOT NULL,
            item_nama            VARCHAR(255) NOT NULL,
            item_spesifikasi     TEXT NULL,
            item_satuan          VARCHAR(64) NOT NULL,
            item_harga_satuan    NUMERIC(18, 2) NOT NULL DEFAULT 0,
            item_aktif           SMALLINT NOT NULL DEFAULT 1,
            created_by           VARCHAR(50) NULL,
            updated_by           VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NULL DEFAULT now(),
            updated_at           TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    v_rel := to_regclass(format('%I.md_item', v_schema));

    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_md_item' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_item ADD CONSTRAINT pk_md_item PRIMARY KEY (item_id)',
            v_schema
        );
    END IF;

    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uk_md_item_tenant_kode' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_item ADD CONSTRAINT uk_md_item_tenant_kode UNIQUE (instansi_id, item_kode)',
            v_schema
        );
    END IF;

    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_item_aktif' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_item ADD CONSTRAINT ck_md_item_aktif CHECK (item_aktif IN (0, 1))',
            v_schema
        );
    END IF;

    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_item_harga_nonneg' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_item ADD CONSTRAINT ck_md_item_harga_nonneg CHECK (item_harga_satuan >= 0)',
            v_schema
        );
    END IF;

    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_item_created_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_item ADD CONSTRAINT fk_md_item_created_by
             FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_item_updated_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_item ADD CONSTRAINT fk_md_item_updated_by
             FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_item_tenant_nama ON %I.md_item (tenant_id, item_nama) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;

    EXECUTE format(
        $sql$
        SELECT COALESCE(
            (SELECT instansi_id FROM %I.md_metode ORDER BY created_at NULLS LAST LIMIT 1),
            (
                SELECT NULLIF(trim(u.meta::jsonb->>'tenant_id'), '')::uuid
                FROM %I.fw_users u
                WHERE u.meta IS NOT NULL
                  AND NULLIF(trim(u.meta::jsonb->>'tenant_id'), '') IS NOT NULL
                ORDER BY CASE WHEN COALESCE(u.isadmin, 0) <> 0 THEN 0 ELSE 1 END, u.user_id
                LIMIT 1
            ),
            'a19e0300-0000-4000-8000-000000000001'::uuid
        )
        $sql$,
        v_schema, v_schema
    ) INTO v_instansi;

    EXECUTE format(
        $sql$
        INSERT INTO %I.md_item (
            instansi_id, item_kode, item_nama, item_spesifikasi, item_satuan, item_harga_satuan,
            item_aktif, created_by, updated_by, created_at, updated_at
        )
        VALUES
            (%L, 'ltp-std', 'Laptop bisnis standar', 'Core i5, RAM 16GB, SSD 512GB', 'unit', 12500000, 1, %L, %L, NOW(), NOW()),
            (%L, 'krt-a4', 'Kertas A4 80gr', 'Rim isi 500 lembar', 'rim', 55000, 1, %L, %L, NOW(), NOW()),
            (%L, 'jasa-kons', 'Jasa konsultansi IT', 'Per hari kerja onsite', 'hari', 2500000, 1, %L, %L, NOW(), NOW())
        ON CONFLICT (instansi_id, item_kode) DO NOTHING
        $sql$,
        v_schema,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor
    );

    RAISE NOTICE '186: md_item siap (schema %).', v_schema;
END $$;
