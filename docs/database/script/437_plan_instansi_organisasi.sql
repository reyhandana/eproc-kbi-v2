-- =============================================================================
-- 437 — plan / plan_item / plan_rkap: tenant_id → instansi_id; plan.unit_id → organisasi_id
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: tabel plan, plan_item; instansi + organisasi untuk backfill
--
-- plan: tambah organisasi_nama (snapshot historis) bila belum ada
-- Idempoten sejauh mungkin. Eksekusi manual (konfirmasi user):
--   ./script/run-pg-sql.sh docs/database/script/437_plan_instansi_organisasi.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_orphan_plan int := 0;
    v_orphan_item int := 0;
    v_orphan_rkap int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.plan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel plan belum ada.';
    END IF;

    -- ── plan: kolom baru ──
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'instansi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan ADD COLUMN instansi_id UUID', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'organisasi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan ADD COLUMN organisasi_id UUID', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'organisasi_nama'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan ADD COLUMN organisasi_nama TEXT', v_schema);
    END IF;

    -- instansi_id dari tenant_id (satu instansi per tenant konfigurasi)
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'tenant_id'
    ) AND to_regclass(format('%I.instansi', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            UPDATE %1$I.plan p
               SET instansi_id = i.instansi_id
              FROM %1$I.instansi i
             WHERE p.instansi_id IS NULL
               AND p.tenant_id = i.tenant_id
        $sql$, v_schema);
    END IF;

    -- organisasi_id dari unit_id (kode teks legacy)
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'unit_id'
    ) AND to_regclass(format('%I.organisasi', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            UPDATE %1$I.plan p
               SET organisasi_id = o.organisasi_id,
                   organisasi_nama = COALESCE(NULLIF(trim(p.organisasi_nama), ''), o.organisasi_nama)
              FROM %1$I.organisasi o
             WHERE p.organisasi_id IS NULL
               AND p.unit_id IS NOT NULL
               AND trim(p.unit_id) <> ''
               AND o.organisasi_kode = p.unit_id
        $sql$, v_schema);
    END IF;

    SELECT COUNT(*)::int INTO v_orphan_plan FROM plan WHERE instansi_id IS NULL;
    IF v_orphan_plan > 0 THEN
        RAISE NOTICE '437: % baris plan tanpa instansi_id — perbaiki manual sebelum NOT NULL.', v_orphan_plan;
    ELSE
        EXECUTE format('ALTER TABLE %I.plan ALTER COLUMN instansi_id SET NOT NULL', v_schema);
    END IF;

    -- ── plan_item: instansi_id ──
    IF to_regclass(format('%I.plan_item', v_schema)) IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = 'plan_item' AND column_name = 'instansi_id'
        ) THEN
            EXECUTE format('ALTER TABLE %I.plan_item ADD COLUMN instansi_id UUID', v_schema);
        END IF;
        EXECUTE format($sql$
            UPDATE %1$I.plan_item pi
               SET instansi_id = p.instansi_id
              FROM %1$I.plan p
             WHERE pi.plan_id = p.plan_id
               AND pi.instansi_id IS NULL
               AND p.instansi_id IS NOT NULL
        $sql$, v_schema);
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = 'plan_item' AND column_name = 'tenant_id'
        ) THEN
            EXECUTE format($sql$
                UPDATE %1$I.plan_item pi
                   SET instansi_id = i.instansi_id
                  FROM %1$I.instansi i
                 WHERE pi.instansi_id IS NULL
                   AND pi.tenant_id = i.tenant_id
            $sql$, v_schema);
        END IF;
        SELECT COUNT(*)::int INTO v_orphan_item FROM plan_item WHERE instansi_id IS NULL;
        IF v_orphan_item > 0 THEN
            RAISE NOTICE '437: % baris plan_item tanpa instansi_id.', v_orphan_item;
        ELSE
            EXECUTE format('ALTER TABLE %I.plan_item ALTER COLUMN instansi_id SET NOT NULL', v_schema);
        END IF;
    END IF;

    -- ── plan_rkap: instansi_id ──
    IF to_regclass(format('%I.plan_rkap', v_schema)) IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = 'plan_rkap' AND column_name = 'instansi_id'
        ) THEN
            EXECUTE format('ALTER TABLE %I.plan_rkap ADD COLUMN instansi_id UUID', v_schema);
        END IF;
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = 'plan_rkap' AND column_name = 'tenant_id'
        ) AND to_regclass(format('%I.instansi', v_schema)) IS NOT NULL THEN
            EXECUTE format($sql$
                UPDATE %1$I.plan_rkap r
                   SET instansi_id = i.instansi_id
                  FROM %1$I.instansi i
                 WHERE r.instansi_id IS NULL
                   AND r.tenant_id = i.tenant_id
            $sql$, v_schema);
        END IF;
        SELECT COUNT(*)::int INTO v_orphan_rkap FROM plan_rkap WHERE instansi_id IS NULL;
        IF v_orphan_rkap > 0 THEN
            RAISE NOTICE '437: % baris plan_rkap tanpa instansi_id.', v_orphan_rkap;
        ELSE
            EXECUTE format('ALTER TABLE %I.plan_rkap ALTER COLUMN instansi_id SET NOT NULL', v_schema);
        END IF;
    END IF;

    -- ── Indeks & unique (ganti tenant → instansi) ──
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_rencana_tenant_status', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_rencana_tenant_tahun', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_rencana_tenant_unit', v_schema);
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_plan_instansi_status ON %I.plan (instansi_id, plan_status)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_plan_instansi_tahun ON %I.plan (instansi_id, plan_tahun)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_plan_organisasi ON %I.plan (organisasi_id)',
        v_schema
    );

    -- Legacy: beberapa header per tenant+tahun+tipe (beda unit_id) → satu per instansi+tahun+tipe
    EXECUTE format($sql$
        WITH ranked AS (
            SELECT p.plan_id,
                   p.instansi_id,
                   p.plan_tahun,
                   p.plan_tipe,
                   ROW_NUMBER() OVER (
                       PARTITION BY p.instansi_id, p.plan_tahun, p.plan_tipe
                       ORDER BY (
                           SELECT COUNT(*)::bigint FROM %1$I.plan_item pi WHERE pi.plan_id = p.plan_id
                       ) DESC,
                       p.created_at ASC NULLS LAST,
                       p.plan_id ASC
                   ) AS rn
              FROM %1$I.plan p
             WHERE p.instansi_id IS NOT NULL
        ),
        losers AS (
            SELECT r.plan_id AS loser_id,
                   k.plan_id AS keeper_id
              FROM ranked r
              JOIN ranked k
                ON k.instansi_id = r.instansi_id
               AND k.plan_tahun = r.plan_tahun
               AND k.plan_tipe = r.plan_tipe
               AND k.rn = 1
             WHERE r.rn > 1
        )
        UPDATE %1$I.plan_item pi
           SET plan_id = l.keeper_id
          FROM losers l
         WHERE pi.plan_id = l.loser_id
    $sql$, v_schema);
    EXECUTE format($sql$
        WITH ranked AS (
            SELECT p.plan_id,
                   p.instansi_id,
                   p.plan_tahun,
                   p.plan_tipe,
                   ROW_NUMBER() OVER (
                       PARTITION BY p.instansi_id, p.plan_tahun, p.plan_tipe
                       ORDER BY (
                           SELECT COUNT(*)::bigint FROM %1$I.plan_item pi WHERE pi.plan_id = p.plan_id
                       ) DESC,
                       p.created_at ASC NULLS LAST,
                       p.plan_id ASC
                   ) AS rn
              FROM %1$I.plan p
             WHERE p.instansi_id IS NOT NULL
        )
        DELETE FROM %1$I.plan p
         USING ranked r
         WHERE p.plan_id = r.plan_id
           AND r.rn > 1
    $sql$, v_schema);

    EXECUTE format(
        'CREATE UNIQUE INDEX IF NOT EXISTS uk_plan_instansi_tahun_tipe ON %I.plan (instansi_id, plan_tahun, plan_tipe)',
        v_schema
    );

    IF to_regclass(format('%I.plan_item', v_schema)) IS NOT NULL THEN
        EXECUTE format('DROP INDEX IF EXISTS %I.idx_rencana_item_tenant', v_schema);
        EXECUTE format('DROP INDEX IF EXISTS %I.idx_rencana_item_tenant_status', v_schema);
        EXECUTE format('DROP INDEX IF EXISTS %I.uk_plan_item_kode', v_schema);
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS idx_plan_item_instansi ON %I.plan_item (instansi_id)',
            v_schema
        );
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS idx_plan_item_instansi_status ON %I.plan_item (instansi_id, plan_item_status)',
            v_schema
        );
        EXECUTE format(
            'CREATE UNIQUE INDEX IF NOT EXISTS uk_plan_item_kode ON %I.plan_item (instansi_id, plan_item_kode) WHERE plan_item_kode IS NOT NULL',
            v_schema
        );
    END IF;

    IF to_regclass(format('%I.plan_rkap', v_schema)) IS NOT NULL THEN
        EXECUTE format('DROP INDEX IF EXISTS %I.idx_plan_rkap_tenant_tahun', v_schema);
        EXECUTE format('DROP INDEX IF EXISTS %I.idx_plan_rkap_tenant_unit', v_schema);
        EXECUTE format(
            'ALTER TABLE %I.plan_rkap DROP CONSTRAINT IF EXISTS uq_plan_rkap_sumber',
            v_schema
        );
        EXECUTE format('DROP INDEX IF EXISTS %I.uq_plan_rkap_sumber', v_schema);
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS idx_plan_rkap_instansi_tahun ON %I.plan_rkap (instansi_id, plan_rkap_tahun)',
            v_schema
        );
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS idx_plan_rkap_instansi_unit ON %I.plan_rkap (instansi_id, plan_rkap_unit)',
            v_schema
        );
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
             WHERE conname = 'uq_plan_rkap_sumber'
               AND conrelid = to_regclass(format('%I.plan_rkap', v_schema))
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.plan_rkap ADD CONSTRAINT uq_plan_rkap_sumber
                 UNIQUE (instansi_id, plan_rkap_sumber, plan_rkap_sumber_id)',
                v_schema
            );
        END IF;
    END IF;

    -- FK instansi (bila belum)
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'fk_plan_instansi' AND conrelid = to_regclass(format('%I.plan', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan ADD CONSTRAINT fk_plan_instansi
             FOREIGN KEY (instansi_id) REFERENCES %I.instansi(instansi_id)',
            v_schema, v_schema
        );
    END IF;

    -- ── DROP kolom lama ──
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan_item' AND column_name = 'tenant_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan_item DROP COLUMN tenant_id', v_schema);
    END IF;
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'tenant_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan DROP COLUMN tenant_id', v_schema);
    END IF;
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'unit_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan DROP COLUMN unit_id', v_schema);
    END IF;
    IF to_regclass(format('%I.plan_rkap', v_schema)) IS NOT NULL
       AND EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan_rkap' AND column_name = 'tenant_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan_rkap DROP COLUMN tenant_id', v_schema);
    END IF;

    RAISE NOTICE '437: plan* instansi_id siap; orphan plan=%, item=%, rkap=% (schema %).',
        v_orphan_plan, v_orphan_item, v_orphan_rkap, v_schema;
END $$;
