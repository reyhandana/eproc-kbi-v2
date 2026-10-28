-- =============================================================================
-- 438 — request: tambah instansi_id (setelah request_id), hapus unit_id
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: tabel request, organisasi, instansi; disarankan 386 sudah jalan
--
-- Urutan fisik kolom: recreate `request` agar instansi_id ordinal ke-2 (PostgreSQL).
-- Idempoten sejauh mungkin. Eksekusi manual (konfirmasi user):
--   ./script/run-pg-sql.sh docs/database/script/438_request_instansi_drop_unit_id.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_orphan int := 0;
    v_col_list text;
    v_rec record;
    v_rel regclass;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    v_rel := to_regclass(format('%I.request', v_schema));
    IF v_rel IS NULL THEN
        RAISE EXCEPTION 'Tabel request belum ada.';
    END IF;

    -- ── instansi_id ──
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'instansi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.request ADD COLUMN instansi_id UUID', v_schema);
    END IF;

    IF to_regclass(format('%I.organisasi', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            UPDATE %1$I.request r
               SET instansi_id = o.instansi_id
              FROM %1$I.organisasi o
             WHERE r.instansi_id IS NULL
               AND r.organisasi_id IS NOT NULL
               AND o.organisasi_id = r.organisasi_id
        $sql$, v_schema);
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'pengusul_organisasi_id'
        ) THEN
            EXECUTE format($sql$
                UPDATE %1$I.request r
                   SET instansi_id = o.instansi_id
                  FROM %1$I.organisasi o
                 WHERE r.instansi_id IS NULL
                   AND r.pengusul_organisasi_id IS NOT NULL
                   AND o.organisasi_id = r.pengusul_organisasi_id
            $sql$, v_schema);
        END IF;
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'unit_id'
    ) AND to_regclass(format('%I.organisasi', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            UPDATE %1$I.request r
               SET instansi_id = o.instansi_id
              FROM %1$I.organisasi o
             WHERE r.instansi_id IS NULL
               AND r.unit_id IS NOT NULL
               AND trim(r.unit_id::text) <> ''
               AND o.organisasi_kode = r.unit_id::text
        $sql$, v_schema);
    END IF;

    IF to_regclass(format('%I.user_jabatan', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            UPDATE %1$I.request r
               SET instansi_id = uj.instansi_id
              FROM %1$I.user_jabatan uj
             WHERE r.instansi_id IS NULL
               AND r.user_jabatan_id IS NOT NULL
               AND uj.user_jabatan_id = r.user_jabatan_id
        $sql$, v_schema);
    END IF;

    SELECT COUNT(*)::int INTO v_orphan FROM request WHERE instansi_id IS NULL;
    IF v_orphan > 0 THEN
        RAISE NOTICE '438: % baris request tanpa instansi_id — perbaiki manual sebelum NOT NULL.', v_orphan;
    ELSE
        EXECUTE format('ALTER TABLE %I.request ALTER COLUMN instansi_id SET NOT NULL', v_schema);
    END IF;

    EXECUTE format('DROP INDEX IF EXISTS %I.idx_usulan_tenant_unit', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_request_unit', v_schema);
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_request_instansi ON %I.request (instansi_id)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_request_instansi_status ON %I.request (instansi_id, request_status)',
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'fk_request_instansi' AND conrelid = v_rel
    ) AND v_orphan = 0 THEN
        EXECUTE format(
            'ALTER TABLE %I.request ADD CONSTRAINT fk_request_instansi
             FOREIGN KEY (instansi_id) REFERENCES %I.instansi(instansi_id)',
            v_schema, v_schema
        );
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'unit_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.request DROP COLUMN unit_id', v_schema);
    END IF;

    COMMENT ON COLUMN request.instansi_id IS 'Instansi pemilik PR; denormalisasi dari organisasi/jabatan pengusul.';

    -- ── Urutan fisik: instansi_id langsung setelah request_id ──
    IF (
        SELECT ordinal_position::int
          FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'instansi_id'
    ) = 2 THEN
        RAISE NOTICE '438: request.instansi_id sudah ordinal 2; skip recreate.';
        RETURN;
    END IF;

    SELECT string_agg(format('%I', c.column_name), ', ' ORDER BY c.bucket, c.ord)
      INTO v_col_list
      FROM (
            SELECT column_name,
                   CASE column_name
                       WHEN 'request_id' THEN 1
                       WHEN 'instansi_id' THEN 2
                       ELSE 3
                   END AS bucket,
                   ordinal_position AS ord
              FROM information_schema.columns
             WHERE table_schema = v_schema
               AND table_name = 'request'
               AND column_name <> 'unit_id'
           ) c;

    IF v_col_list IS NULL OR v_col_list = '' THEN
        RAISE EXCEPTION '438: tidak bisa membaca kolom request.';
    END IF;

    CREATE TEMP TABLE _438_fk_in (
        tbl text NOT NULL,
        conname name NOT NULL,
        def text NOT NULL
    ) ON COMMIT DROP;
    CREATE TEMP TABLE _438_req_self (
        conname name NOT NULL,
        def text NOT NULL
    ) ON COMMIT DROP;

    INSERT INTO _438_fk_in (tbl, conname, def)
    SELECT conrelid::regclass::text,
           conname,
           pg_get_constraintdef(oid, true)
      FROM pg_constraint
     WHERE confrelid = v_rel
       AND contype = 'f';

    INSERT INTO _438_req_self (conname, def)
    SELECT conname, pg_get_constraintdef(oid, true)
      FROM pg_constraint
     WHERE conrelid = v_rel
       AND contype IN ('c', 'f')
       AND conname <> 'pk_request';

    EXECUTE format('CREATE TABLE %I.request__438_new AS SELECT %s FROM %I.request WHERE false', v_schema, v_col_list, v_schema);
    EXECUTE format('INSERT INTO %I.request__438_new SELECT %s FROM %I.request', v_schema, v_col_list, v_schema);

    FOR v_rec IN SELECT tbl, conname FROM _438_fk_in LOOP
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', v_rec.tbl, v_rec.conname);
    END LOOP;

    EXECUTE format('DROP TABLE %I.request', v_schema);
    EXECUTE format('ALTER TABLE %I.request__438_new RENAME TO request', v_schema);

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint c
         JOIN pg_class t ON t.oid = c.conrelid
         JOIN pg_namespace n ON n.oid = t.relnamespace
         WHERE n.nspname = v_schema AND t.relname = 'request' AND c.contype = 'p'
    ) THEN
        EXECUTE format('ALTER TABLE %I.request ADD CONSTRAINT pk_request PRIMARY KEY (request_id)', v_schema);
    END IF;

    FOR v_rec IN SELECT conname, def FROM _438_req_self LOOP
        BEGIN
            EXECUTE format('ALTER TABLE %I.request ADD CONSTRAINT %I %s', v_schema, v_rec.conname, v_rec.def);
        EXCEPTION
            WHEN duplicate_object THEN NULL;
        END;
    END LOOP;

    FOR v_rec IN SELECT tbl, conname, def FROM _438_fk_in LOOP
        EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', v_rec.tbl, v_rec.conname, v_rec.def);
    END LOOP;

    IF v_orphan = 0 AND NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'fk_request_instansi'
           AND conrelid = to_regclass(format('%I.request', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.request ADD CONSTRAINT fk_request_instansi
             FOREIGN KEY (instansi_id) REFERENCES %I.instansi(instansi_id)',
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_request_instansi ON %I.request (instansi_id)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_request_instansi_status ON %I.request (instansi_id, request_status)',
        v_schema
    );

    RAISE NOTICE '438: request.instansi_id siap (ordinal 2); orphan=%.', v_orphan;
END $$;
