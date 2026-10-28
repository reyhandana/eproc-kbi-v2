-- =============================================================================
-- 442 — plan + plan_rkap: kolom organisasi_kode (snapshot dari master organisasi)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- plan.organisasi_kode diisi dari organisasi.organisasi_kode via organisasi_id
-- plan_rkap.organisasi_kode diisi dari organisasi (cocok kode atau nama unit)
--
--   bash script/run-pg-sql.sh docs/database/script/442_plan_plan_rkap_organisasi_kode.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n_plan int := 0;
    v_n_rkap int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.plan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel plan belum ada.';
    END IF;

    -- ── plan.organisasi_kode ──
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'organisasi_kode'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan ADD COLUMN organisasi_kode TEXT', v_schema);
    END IF;

    IF to_regclass(format('%I.organisasi', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            UPDATE %1$I.plan p
               SET organisasi_kode = o.organisasi_kode
              FROM %1$I.organisasi o
             WHERE p.organisasi_id = o.organisasi_id
               AND (p.organisasi_kode IS NULL OR trim(p.organisasi_kode) = '')
        $sql$, v_schema);
        GET DIAGNOSTICS v_n_plan = ROW_COUNT;
    END IF;

    COMMENT ON COLUMN plan.organisasi_kode IS 'Kode unit pengusul (snapshot organisasi saat simpan).';

    -- Header boleh beda unit pengusul pada tahun/tipe yang sama
    EXECUTE format('DROP INDEX IF EXISTS %I.uk_plan_instansi_tahun_tipe', v_schema);
    EXECUTE format(
        'CREATE UNIQUE INDEX IF NOT EXISTS uk_plan_instansi_tahun_tipe_org
         ON %I.plan (instansi_id, plan_tahun, plan_tipe, organisasi_id)
         WHERE organisasi_id IS NOT NULL',
        v_schema
    );

    -- ── plan_rkap.organisasi_kode (+ organisasi_id / nama bila belum) ──
    IF to_regclass(format('%I.plan_rkap', v_schema)) IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = 'plan_rkap' AND column_name = 'organisasi_id'
        ) THEN
            EXECUTE format('ALTER TABLE %I.plan_rkap ADD COLUMN organisasi_id UUID', v_schema);
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = 'plan_rkap' AND column_name = 'organisasi_kode'
        ) THEN
            EXECUTE format('ALTER TABLE %I.plan_rkap ADD COLUMN organisasi_kode TEXT', v_schema);
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = 'plan_rkap' AND column_name = 'organisasi_nama'
        ) THEN
            EXECUTE format('ALTER TABLE %I.plan_rkap ADD COLUMN organisasi_nama TEXT', v_schema);
        END IF;

        IF to_regclass(format('%I.organisasi', v_schema)) IS NOT NULL THEN
            EXECUTE format($sql$
                UPDATE %1$I.plan_rkap r
                   SET organisasi_id = COALESCE(r.organisasi_id, o.organisasi_id),
                       organisasi_kode = COALESCE(NULLIF(trim(r.organisasi_kode), ''), o.organisasi_kode),
                       organisasi_nama = COALESCE(NULLIF(trim(r.organisasi_nama), ''), o.organisasi_nama)
                  FROM %1$I.organisasi o
                 WHERE o.instansi_id = r.instansi_id
                   AND (
                        (r.organisasi_id IS NOT NULL AND o.organisasi_id = r.organisasi_id)
                     OR (NULLIF(trim(r.plan_rkap_unit), '') IS NOT NULL
                         AND (o.organisasi_kode = r.plan_rkap_unit OR o.organisasi_nama = r.plan_rkap_unit))
                   )
                   AND (
                        r.organisasi_kode IS NULL OR trim(r.organisasi_kode) = ''
                     OR r.organisasi_id IS NULL
                   )
            $sql$, v_schema);
            GET DIAGNOSTICS v_n_rkap = ROW_COUNT;
        END IF;

        COMMENT ON COLUMN plan_rkap.organisasi_kode IS 'Kode unit pos anggaran (snapshot organisasi).';
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS idx_plan_rkap_organisasi ON %I.plan_rkap (organisasi_id)',
            v_schema
        );
    END IF;

    RAISE NOTICE '442: organisasi_kode plan backfill=%, plan_rkap backfill=% (schema %).',
        v_n_plan, v_n_rkap, v_schema;
END $$;
