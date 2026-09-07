-- =============================================================================
-- 036 — DDL domain: tabel rencana eProcurement (Plan 06 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: rencana, rencana_item
--
-- Catatan: unit_id VARCHAR(50) nullable TANPA FK (master unit belum ada)
--          rencana_tipe tidak menyimpan 'none' (none = modul off via plan_type)
--          rencana_item_saldo diinisialisasi = pagu; konsumsi oleh plan 08/09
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
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_rencana_pk_audit(p_schema text, p_table text, p_pk text)
    RETURNS void
    LANGUAGE plpgsql
    AS $fn$
    DECLARE
        v_rel oid;
        v_con text;
        v_col text;
    BEGIN
        v_rel := to_regclass(format('%I.%I', p_schema, p_table));
        IF v_rel IS NULL THEN
            RAISE EXCEPTION 'Tabel %.% tidak ditemukan.', p_schema, p_table;
        END IF;

        v_con := 'pk_' || p_table;
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = v_con AND conrelid = v_rel
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.%I ADD CONSTRAINT %I PRIMARY KEY (%I)',
                p_schema, p_table, v_con, p_pk
            );
        END IF;

        FOREACH v_col IN ARRAY ARRAY['created_by', 'updated_by', 'approved_by']
        LOOP
            IF NOT EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = p_schema
                  AND table_name = p_table
                  AND column_name = v_col
            ) THEN
                CONTINUE;
            END IF;

            v_con := 'fk_' || p_table || '_' || v_col;
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint WHERE conname = v_con AND conrelid = v_rel
            ) THEN
                EXECUTE format(
                    'ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
                    p_schema, p_table, v_con, v_col, p_schema
                );
            END IF;
        END LOOP;
    END
    $fn$;
    $create$;

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_rencana_add_fk(
        p_schema text,
        p_table text,
        p_conname text,
        p_cols text,
        p_ref_table text,
        p_ref_cols text,
        p_on_delete text
    )
    RETURNS void
    LANGUAGE plpgsql
    AS $fn$
    DECLARE
        v_rel oid;
    BEGIN
        v_rel := to_regclass(format('%I.%I', p_schema, p_table));
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = p_conname AND conrelid = v_rel
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY (%s) REFERENCES %I.%I (%s) %s ON UPDATE CASCADE',
                p_schema, p_table, p_conname, p_cols, p_schema, p_ref_table, p_ref_cols, p_on_delete
            );
        END IF;
    END
    $fn$;
    $create$;

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_rencana_add_chk(
        p_schema text,
        p_table text,
        p_conname text,
        p_expr text
    )
    RETURNS void
    LANGUAGE plpgsql
    AS $fn$
    DECLARE
        v_rel oid;
    BEGIN
        v_rel := to_regclass(format('%I.%I', p_schema, p_table));
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = p_conname AND conrelid = v_rel
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                p_schema, p_table, p_conname, p_expr
            );
        END IF;
    END
    $fn$;
    $create$;

    -- ── rencana ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.rencana (
            rencana_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id      UUID NOT NULL,
            rencana_tipe   VARCHAR(16) NOT NULL,
            rencana_tahun  INTEGER NOT NULL,
            unit_id        VARCHAR(50) NULL,
            rencana_status VARCHAR(32) NOT NULL DEFAULT 'draft',
            created_by     VARCHAR(50) NULL,
            updated_by     VARCHAR(50) NULL,
            approved_by    VARCHAR(50) NULL,
            created_at     TIMESTAMPTZ NULL DEFAULT now(),
            updated_at     TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── rencana_item ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.rencana_item (
            rencana_item_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            rencana_id            UUID NOT NULL,
            tenant_id             UUID NOT NULL,
            rencana_item_nama     VARCHAR(255) NOT NULL,
            rencana_item_pagu     NUMERIC(18,2) NOT NULL,
            rencana_item_saldo    NUMERIC(18,2) NOT NULL,
            rencana_item_kategori VARCHAR(16) NULL,
            created_by            VARCHAR(50) NULL,
            updated_by            VARCHAR(50) NULL,
            approved_by           VARCHAR(50) NULL,
            created_at            TIMESTAMPTZ NULL DEFAULT now(),
            updated_at            TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    PERFORM pg_temp.eproc_rencana_pk_audit(v_schema, 'rencana', 'rencana_id');
    PERFORM pg_temp.eproc_rencana_pk_audit(v_schema, 'rencana_item', 'rencana_item_id');

    PERFORM pg_temp.eproc_rencana_add_fk(v_schema, 'rencana_item', 'fk_rencana_item_rencana',
        'rencana_id', 'rencana', 'rencana_id', 'ON DELETE CASCADE');

    PERFORM pg_temp.eproc_rencana_add_chk(v_schema, 'rencana', 'chk_rencana_tipe',
        $expr$rencana_tipe IN ('rup', 'rkat', 'rkap')$expr$);
    PERFORM pg_temp.eproc_rencana_add_chk(v_schema, 'rencana', 'chk_rencana_status',
        $expr$rencana_status IN ('draft', 'menunggu_approval', 'aktif', 'ditolak', 'arsip')$expr$);
    PERFORM pg_temp.eproc_rencana_add_chk(v_schema, 'rencana_item', 'chk_rencana_item_kategori',
        $expr$rencana_item_kategori IS NULL OR rencana_item_kategori IN ('capex', 'opex')$expr$);
    PERFORM pg_temp.eproc_rencana_add_chk(v_schema, 'rencana_item', 'chk_rencana_item_pagu',
        $expr$rencana_item_pagu >= 0$expr$);
    PERFORM pg_temp.eproc_rencana_add_chk(v_schema, 'rencana_item', 'chk_rencana_item_saldo',
        $expr$rencana_item_saldo >= 0$expr$);

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_rencana_tenant_tahun
            ON %I.rencana (tenant_id, rencana_tahun) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_rencana_tenant_status
            ON %I.rencana (tenant_id, rencana_status) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_rencana_tenant_unit
            ON %I.rencana (tenant_id, unit_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_rencana_item_rencana
            ON %I.rencana_item (rencana_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_rencana_item_tenant
            ON %I.rencana_item (tenant_id) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.rencana IS
            'Header rencana anggaran (rup|rkat|rkap). Modul: eproc-rencana. none = off via plan_type.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.rencana.unit_id IS
            'Kode unit nullable tanpa FK — master unit belum ada.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.rencana_item IS
            'Item pagu/saldo rencana; saldo init=pagu; konsumsi oleh eproc-usulan/eproc-paket.' $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL tabel rencana eProcurement diterapkan di schema %.', v_schema;
END $$;
