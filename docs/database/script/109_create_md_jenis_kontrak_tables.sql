-- =============================================================================
-- 109 — DDL + seed katalog jenis kontrak (md_jenis_kontrak)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: schema + fw_users
--
-- Flag sistem: is_boq, is_milestone, is_kpi, is_po_turunan — SMALLINT 0/1
-- Seed: lumsum, harga_satuan, turnkey, payung, berbasis_kinerja
--
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint / ON CONFLICT kode
-- Eksekusi manual user — jangan dijalankan oleh agent
--   ./script/run-pg-sql.sh docs/database/script/109_create_md_jenis_kontrak_tables.sql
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
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.md_jenis_kontrak (
            jenis_kontrak_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            jenis_kontrak_kode   VARCHAR(64) NOT NULL,
            jenis_kontrak        VARCHAR(128) NOT NULL,
            is_boq               SMALLINT NOT NULL DEFAULT 0,
            is_milestone         SMALLINT NOT NULL DEFAULT 0,
            is_kpi               SMALLINT NOT NULL DEFAULT 0,
            is_po_turunan        SMALLINT NOT NULL DEFAULT 0,
            created_by           VARCHAR(50) NULL,
            updated_by           VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NULL DEFAULT now(),
            updated_at           TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    v_rel := to_regclass(format('%I.md_jenis_kontrak', v_schema));

    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_md_jenis_kontrak' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_kontrak ADD CONSTRAINT pk_md_jenis_kontrak PRIMARY KEY (jenis_kontrak_id)',
            v_schema
        );
    END IF;

    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uk_md_jenis_kontrak_tenant_kode' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_kontrak ADD CONSTRAINT uk_md_jenis_kontrak_tenant_kode UNIQUE (instansi_id, jenis_kontrak_kode)',
            v_schema
        );
    END IF;

    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uk_md_jenis_kontrak_tenant_nama' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_kontrak ADD CONSTRAINT uk_md_jenis_kontrak_tenant_nama UNIQUE (tenant_id, jenis_kontrak)',
            v_schema
        );
    END IF;

    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_jenis_kontrak_is_boq' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_kontrak ADD CONSTRAINT ck_md_jenis_kontrak_is_boq CHECK (is_boq IN (0, 1))',
            v_schema
        );
    END IF;
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_jenis_kontrak_is_milestone' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_kontrak ADD CONSTRAINT ck_md_jenis_kontrak_is_milestone CHECK (is_milestone IN (0, 1))',
            v_schema
        );
    END IF;
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_jenis_kontrak_is_kpi' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_kontrak ADD CONSTRAINT ck_md_jenis_kontrak_is_kpi CHECK (is_kpi IN (0, 1))',
            v_schema
        );
    END IF;
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_jenis_kontrak_is_po_turunan' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_kontrak ADD CONSTRAINT ck_md_jenis_kontrak_is_po_turunan CHECK (is_po_turunan IN (0, 1))',
            v_schema
        );
    END IF;

    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_jenis_kontrak_created_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_kontrak ADD CONSTRAINT fk_md_jenis_kontrak_created_by
             FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF v_rel IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_jenis_kontrak_updated_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_kontrak ADD CONSTRAINT fk_md_jenis_kontrak_updated_by
             FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_jenis_kontrak_tenant
            ON %I.md_jenis_kontrak (tenant_id, jenis_kontrak) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.md_jenis_kontrak IS
            'Katalog jenis kontrak per tenant; flag BOQ/milestone/KPI/PO turunan (0/1)' $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;

    EXECUTE format(
        $sql$
        SELECT COALESCE(
            (SELECT instansi_id FROM %I.md_jenis_kontrak ORDER BY created_at NULLS LAST LIMIT 1),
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
        v_schema, v_schema, v_schema
    ) INTO v_instansi;

    EXECUTE format(
        $sql$
        INSERT INTO %I.md_jenis_kontrak (
            instansi_id, jenis_kontrak_kode, jenis_kontrak,
            is_boq, is_milestone, is_kpi, is_po_turunan,
            created_by, updated_by, created_at, updated_at
        )
        VALUES
            (%L, 'lumsum', 'Lumsum', 0, 1, 0, 0, %L, %L, NOW(), NOW()),
            (%L, 'harga_satuan', 'Harga Satuan', 1, 0, 0, 0, %L, %L, NOW(), NOW()),
            (%L, 'turnkey', 'Turnkey', 0, 1, 0, 0, %L, %L, NOW(), NOW()),
            (%L, 'payung', 'Payung', 1, 0, 0, 1, %L, %L, NOW(), NOW()),
            (%L, 'berbasis_kinerja', 'Berbasis Kinerja', 0, 1, 1, 0, %L, %L, NOW(), NOW())
        ON CONFLICT (instansi_id, jenis_kontrak_kode) DO UPDATE
        SET
            jenis_kontrak = EXCLUDED.jenis_kontrak,
            is_boq = EXCLUDED.is_boq,
            is_milestone = EXCLUDED.is_milestone,
            is_kpi = EXCLUDED.is_kpi,
            is_po_turunan = EXCLUDED.is_po_turunan,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        $sql$,
        v_schema,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor,
        v_instansi, v_actor, v_actor
    );

    RAISE NOTICE '109: md_jenis_kontrak + seed 5 jenis siap di schema % (tenant %).', v_schema, v_instansi;
END $$;
