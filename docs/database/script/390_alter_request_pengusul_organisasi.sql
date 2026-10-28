-- =============================================================================
-- 390 — request: pengusul_organisasi_id / pengusul_organisasi_nama (Unit Pemohon)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Pemisahan:
--   organisasi_id / organisasi_nama / jabatan_* / user_jabatan_id → konteks login
--   pengusul_organisasi_* → pilihan Unit Pemohon (picklist hierarki)
--
-- Backfill: salin organisasi_* yang ada ke pengusul_* (data lama = unit yang tersimpan).
--
--   ./script/run-pg-sql.sh docs/database/script/390_alter_request_pengusul_organisasi.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel request belum ada.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request'
           AND column_name = 'pengusul_organisasi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.request ADD COLUMN pengusul_organisasi_id UUID', v_schema);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request'
           AND column_name = 'pengusul_organisasi_nama'
    ) THEN
        EXECUTE format('ALTER TABLE %I.request ADD COLUMN pengusul_organisasi_nama TEXT', v_schema);
    END IF;

    -- Backfill Unit Pemohon dari organisasi yang tersimpan (seed / data lama)
    EXECUTE format($sql$
        UPDATE %1$I.request r
           SET pengusul_organisasi_id = COALESCE(r.pengusul_organisasi_id, r.organisasi_id),
               pengusul_organisasi_nama = COALESCE(
                   NULLIF(trim(r.pengusul_organisasi_nama), ''),
                   NULLIF(trim(r.organisasi_nama), ''),
                   o.organisasi_nama
               )
          FROM %1$I.organisasi o
         WHERE o.organisasi_id = COALESCE(r.pengusul_organisasi_id, r.organisasi_id)
           AND (
                r.pengusul_organisasi_id IS NULL
                OR NULLIF(trim(r.pengusul_organisasi_nama), '') IS NULL
           )
    $sql$, v_schema);
    GET DIAGNOSTICS v_n = ROW_COUNT;

    -- Sinkron organisasi_* ke penempatan login (user_jabatan) bila masih kosong nama
    EXECUTE format($sql$
        UPDATE %1$I.request r
           SET organisasi_id = COALESCE(r.organisasi_id, uj.organisasi_id),
               organisasi_nama = COALESCE(
                   NULLIF(trim(r.organisasi_nama), ''),
                   NULLIF(trim(uj.organisasi_nama), ''),
                   o.organisasi_nama
               ),
               jabatan_id = COALESCE(r.jabatan_id, uj.jabatan_id),
               jabatan_nama = COALESCE(
                   NULLIF(trim(r.jabatan_nama), ''),
                   NULLIF(trim(uj.jabatan_nama), ''),
                   j.jabatan_nama
               )
          FROM %1$I.user_jabatan uj
          LEFT JOIN %1$I.jabatan j ON j.jabatan_id = uj.jabatan_id
          LEFT JOIN %1$I.organisasi o ON o.organisasi_id = uj.organisasi_id
         WHERE r.user_jabatan_id = uj.user_jabatan_id
    $sql$, v_schema);

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_request_pengusul_organisasi'
          AND conrelid = to_regclass(format('%I.request', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.request ADD CONSTRAINT fk_request_pengusul_organisasi
             FOREIGN KEY (pengusul_organisasi_id) REFERENCES %I.organisasi(organisasi_id)
             ON UPDATE CASCADE ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_request_pengusul_organisasi ON %I.request (pengusul_organisasi_id)',
        v_schema
    );

    RAISE NOTICE '390: pengusul_organisasi_* siap; backfill ≈ %; schema %.', v_n, v_schema;
END $$;
