-- =============================================================================
-- 387 — plan: user_id, organisasi_id, user_jabatan_id, jabatan_id + snapshot nama
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090 (organisasi, jabatan, user_jabatan), tabel plan
--
-- Kolom historis (snapshot teks tidak ikut berubah bila master diganti):
--   jabatan_nama, organisasi_nama
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/387_alter_plan_user_jabatan.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_backfill int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.plan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel plan belum ada.';
    END IF;
    IF to_regclass(format('%I.user_jabatan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel user_jabatan belum ada.';
    END IF;

    -- ── Kolom baru ──
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'user_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan ADD COLUMN user_id VARCHAR(50)', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'organisasi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan ADD COLUMN organisasi_id UUID', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'user_jabatan_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan ADD COLUMN user_jabatan_id UUID', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'jabatan_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan ADD COLUMN jabatan_id UUID', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'jabatan_nama'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan ADD COLUMN jabatan_nama TEXT', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'plan' AND column_name = 'organisasi_nama'
    ) THEN
        EXECUTE format('ALTER TABLE %I.plan ADD COLUMN organisasi_nama TEXT', v_schema);
    END IF;

    -- ── Backfill dari created_by → user_jabatan primary / aktif pertama ──
    EXECUTE format($sql$
        UPDATE %1$I.plan p
           SET user_id = uj.user_id,
               organisasi_id = uj.organisasi_id,
               user_jabatan_id = uj.user_jabatan_id,
               jabatan_id = uj.jabatan_id,
               jabatan_nama = COALESCE(NULLIF(trim(uj.jabatan_nama), ''), j.jabatan_nama),
               organisasi_nama = COALESCE(NULLIF(trim(uj.organisasi_nama), ''), o.organisasi_nama),
               unit_id = COALESCE(NULLIF(trim(p.unit_id), ''), uj.organisasi_kode, o.organisasi_kode)
          FROM %1$I.user_jabatan uj
          LEFT JOIN %1$I.jabatan j ON j.jabatan_id = uj.jabatan_id
          LEFT JOIN %1$I.organisasi o ON o.organisasi_id = uj.organisasi_id
         WHERE p.user_jabatan_id IS NULL
           AND uj.active = 1
           AND uj.user_id = p.created_by
           AND uj.is_primary = 1
    $sql$, v_schema);
    GET DIAGNOSTICS v_backfill = ROW_COUNT;

    EXECUTE format($sql$
        UPDATE %1$I.plan p
           SET user_id = sub.user_id,
               organisasi_id = sub.organisasi_id,
               user_jabatan_id = sub.user_jabatan_id,
               jabatan_id = sub.jabatan_id,
               jabatan_nama = sub.jabatan_nama,
               organisasi_nama = sub.organisasi_nama,
               unit_id = COALESCE(NULLIF(trim(p.unit_id), ''), sub.organisasi_kode)
          FROM (
                SELECT DISTINCT ON (p2.plan_id)
                       p2.plan_id,
                       uj.user_id,
                       uj.organisasi_id,
                       uj.user_jabatan_id,
                       uj.jabatan_id,
                       COALESCE(NULLIF(trim(uj.jabatan_nama), ''), j.jabatan_nama) AS jabatan_nama,
                       COALESCE(NULLIF(trim(uj.organisasi_nama), ''), o.organisasi_nama) AS organisasi_nama,
                       COALESCE(uj.organisasi_kode, o.organisasi_kode) AS organisasi_kode
                  FROM %1$I.plan p2
                  JOIN %1$I.user_jabatan uj ON uj.user_id = p2.created_by AND uj.active = 1
                  LEFT JOIN %1$I.jabatan j ON j.jabatan_id = uj.jabatan_id
                  LEFT JOIN %1$I.organisasi o ON o.organisasi_id = uj.organisasi_id
                 WHERE p2.user_jabatan_id IS NULL
                 ORDER BY p2.plan_id, uj.is_primary DESC, uj.user_jabatan_id
          ) sub
         WHERE p.plan_id = sub.plan_id
           AND p.user_jabatan_id IS NULL
    $sql$, v_schema);

    -- Fallback: user_id = created_by bila masih kosong
    EXECUTE format($sql$
        UPDATE %1$I.plan
           SET user_id = created_by
         WHERE user_id IS NULL AND created_by IS NOT NULL
    $sql$, v_schema);

    -- ── FK + indeks (nullable — header lama boleh tanpa penempatan) ──
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'fk_plan_user'
           AND conrelid = to_regclass(format('%I.plan', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan ADD CONSTRAINT fk_plan_user
             FOREIGN KEY (user_id) REFERENCES %I.fw_users(user_id)
             ON UPDATE CASCADE ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'fk_plan_organisasi'
           AND conrelid = to_regclass(format('%I.plan', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan ADD CONSTRAINT fk_plan_organisasi
             FOREIGN KEY (organisasi_id) REFERENCES %I.organisasi(organisasi_id)
             ON UPDATE CASCADE ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'fk_plan_user_jabatan'
           AND conrelid = to_regclass(format('%I.plan', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan ADD CONSTRAINT fk_plan_user_jabatan
             FOREIGN KEY (user_jabatan_id) REFERENCES %I.user_jabatan(user_jabatan_id)
             ON UPDATE CASCADE ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'fk_plan_jabatan'
           AND conrelid = to_regclass(format('%I.plan', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.plan ADD CONSTRAINT fk_plan_jabatan
             FOREIGN KEY (jabatan_id) REFERENCES %I.jabatan(jabatan_id)
             ON UPDATE CASCADE ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_plan_organisasi ON %I.plan (organisasi_id)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_plan_user_jabatan ON %I.plan (user_jabatan_id)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_plan_user ON %I.plan (user_id)',
        v_schema
    );

    RAISE NOTICE '387: plan konteks jabatan siap; backfill primary = % (schema %).',
        v_backfill, v_schema;
END $$;
