-- =============================================================================
-- 032 — DDL domain: tabel tenant_config (Plan 04 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: tenant_config (feature flag / TenantConfig per tenant)
--
-- Prasyarat: schema + tabel fw_users dari snapshot framework
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint sebelum ADD
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_rel oid;
    v_con text;
    v_col text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    -- ── tenant_config ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.tenant_config (
            tenant_config_id    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id           UUID NOT NULL,
            tenant_config_json  JSONB NOT NULL,
            created_by          VARCHAR(50) NULL,
            updated_by          VARCHAR(50) NULL,
            approved_by         VARCHAR(50) NULL,
            created_at          TIMESTAMPTZ NULL DEFAULT now(),
            updated_at          TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    v_rel := to_regclass(format('%I.tenant_config', v_schema));

    -- PK
    v_con := 'pk_tenant_config';
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = v_con AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.tenant_config ADD CONSTRAINT %I PRIMARY KEY (tenant_config_id)',
            v_schema, v_con
        );
    END IF;

    -- UNIQUE tenant_id
    v_con := 'uq_tenant_config_tenant_id';
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = v_con AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.tenant_config ADD CONSTRAINT %I UNIQUE (tenant_id)',
            v_schema, v_con
        );
    END IF;

    -- FK audit → fw_users
    FOREACH v_col IN ARRAY ARRAY['created_by', 'updated_by', 'approved_by']
    LOOP
        v_con := 'fk_tenant_config_' || v_col;
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = v_con AND conrelid = v_rel
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.tenant_config ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
                v_schema, v_con, v_col, v_schema
            );
        END IF;
    END LOOP;

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_tenant_config_tenant_id ON %I.tenant_config (tenant_id)',
        v_schema
    );

    EXECUTE format(
        $sql$
        COMMENT ON TABLE %I.tenant_config IS
            'Konfigurasi mesin eProcurement per tenant (EprocFlags + ekstensi JSONB). Modul: eproc-config-engine.'
        $sql$,
        v_schema
    );

    RAISE NOTICE 'Tabel tenant_config siap di schema %.', v_schema;
END $$;
