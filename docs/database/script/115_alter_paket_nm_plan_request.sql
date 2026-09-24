-- =============================================================================
-- 115 — paket N:M request + plan-only (drop 1:1 usulan)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 114 (plan/request*), 042 (paket)
-- Idempoten. Eksekusi manual user.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel oid;
    v_con text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.paket', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.request tidak ditemukan. Jalankan 114 dulu.', v_schema;
    END IF;
    IF to_regclass(format('%I.plan_item', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.plan_item tidak ditemukan. Jalankan 114 dulu.', v_schema;
    END IF;

    v_rel := to_regclass(format('%I.paket', v_schema));

    -- Drop UNIQUE 1:1
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_paket_usulan' AND conrelid = v_rel) THEN
        EXECUTE format('ALTER TABLE %I.paket DROP CONSTRAINT uq_paket_usulan', v_schema);
    END IF;

    -- Drop FK ke usulan/request pada kolom usulan_id (nama lama atau sudah di-rename)
    FOREACH v_con IN ARRAY ARRAY['fk_paket_usulan', 'fk_paket_request']
    LOOP
        IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = v_con AND conrelid = v_rel) THEN
            EXECUTE format('ALTER TABLE %I.paket DROP CONSTRAINT %I', v_schema, v_con);
        END IF;
    END LOOP;

    -- Create paket_request
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.paket_request (
            paket_request_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            paket_id             UUID NOT NULL,
            request_id           UUID NOT NULL,
            paket_request_qty    NUMERIC(18,4) NULL,
            paket_request_nilai  NUMERIC(18,2) NULL,
            created_by           VARCHAR(50) NULL,
            updated_by           VARCHAR(50) NULL,
            approved_by          VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NULL DEFAULT now(),
            updated_at           TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'pk_paket_request'
          AND conrelid = to_regclass(format('%I.paket_request', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_request ADD CONSTRAINT pk_paket_request PRIMARY KEY (paket_request_id)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'uq_paket_request_paket_request'
          AND conrelid = to_regclass(format('%I.paket_request', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_request ADD CONSTRAINT uq_paket_request_paket_request UNIQUE (paket_id, request_id)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_paket_request_paket'
          AND conrelid = to_regclass(format('%I.paket_request', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_request ADD CONSTRAINT fk_paket_request_paket
             FOREIGN KEY (paket_id) REFERENCES %I.paket (paket_id) ON DELETE CASCADE ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_paket_request_request'
          AND conrelid = to_regclass(format('%I.paket_request', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_request ADD CONSTRAINT fk_paket_request_request
             FOREIGN KEY (request_id) REFERENCES %I.request (request_id) ON DELETE RESTRICT ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    -- Backfill dari paket.usulan_id bila kolom masih ada
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = v_schema AND table_name = 'paket' AND column_name = 'usulan_id'
    ) THEN
        EXECUTE format(
            $sql$
            INSERT INTO %I.paket_request (tenant_id, paket_id, request_id, created_at)
            SELECT p.tenant_id, p.paket_id, p.usulan_id, COALESCE(p.created_at, now())
            FROM %I.paket p
            WHERE p.usulan_id IS NOT NULL
              AND NOT EXISTS (
                  SELECT 1 FROM %I.paket_request pr
                  WHERE pr.paket_id = p.paket_id AND pr.request_id = p.usulan_id
              )
            $sql$,
            v_schema, v_schema, v_schema
        );
        EXECUTE format('ALTER TABLE %I.paket ALTER COLUMN usulan_id DROP NOT NULL', v_schema);
        EXECUTE format('ALTER TABLE %I.paket DROP COLUMN usulan_id', v_schema);
    ELSIF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = v_schema AND table_name = 'paket' AND column_name = 'request_id'
    ) THEN
        -- bila sempat di-rename ke request_id sebelum skrip ini
        EXECUTE format(
            $sql$
            INSERT INTO %I.paket_request (tenant_id, paket_id, request_id, created_at)
            SELECT p.tenant_id, p.paket_id, p.request_id, COALESCE(p.created_at, now())
            FROM %I.paket p
            WHERE p.request_id IS NOT NULL
              AND NOT EXISTS (
                  SELECT 1 FROM %I.paket_request pr
                  WHERE pr.paket_id = p.paket_id AND pr.request_id = p.request_id
              )
            $sql$,
            v_schema, v_schema, v_schema
        );
        EXECUTE format('ALTER TABLE %I.paket DROP COLUMN IF EXISTS request_id', v_schema);
    END IF;

    -- plan_item_id pada paket
    EXECUTE format(
        'ALTER TABLE %I.paket ADD COLUMN IF NOT EXISTS plan_item_id UUID NULL',
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_paket_plan_item' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket ADD CONSTRAINT fk_paket_plan_item
             FOREIGN KEY (plan_item_id) REFERENCES %I.plan_item (plan_item_id)
             ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    RAISE NOTICE '115 OK: paket_request + plan_item_id; usulan_id dropped on paket';
END;
$$;
