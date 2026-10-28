-- =============================================================================
-- 388 — request: konteks pengusul + snapshot historis; RBAC user_jabatan_list
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090 (user_jabatan), tabel request; organisasi_id sudah ada
--
-- Kolom (nullable dulu, backfill dari created_by / user_jabatan):
--   user_id, user_jabatan_id, jabatan_id, jabatan_nama, organisasi_nama
-- Tidak DROP tenant_id (itu bagian 386 — opsional terpisah).
--
--   ./script/run-pg-sql.sh docs/database/script/388_alter_request_work_context_snapshot.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mod text;
    v_backfill int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.request', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel request belum ada.';
    END IF;
    IF to_regclass(format('%I.user_jabatan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel user_jabatan belum ada.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'user_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.request ADD COLUMN user_id VARCHAR(50)', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'user_jabatan_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.request ADD COLUMN user_jabatan_id UUID', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'jabatan_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.request ADD COLUMN jabatan_id UUID', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'jabatan_nama'
    ) THEN
        EXECUTE format('ALTER TABLE %I.request ADD COLUMN jabatan_nama TEXT', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'organisasi_nama'
    ) THEN
        EXECUTE format('ALTER TABLE %I.request ADD COLUMN organisasi_nama TEXT', v_schema);
    END IF;

    -- Backfill dari penempatan jabatan pembuat
    EXECUTE format($sql$
        UPDATE %1$I.request r
           SET user_id = uj.user_id,
               user_jabatan_id = uj.user_jabatan_id,
               jabatan_id = uj.jabatan_id,
               jabatan_nama = COALESCE(NULLIF(trim(uj.jabatan_nama), ''), j.jabatan_nama),
               organisasi_nama = COALESCE(NULLIF(trim(uj.organisasi_nama), ''), o.organisasi_nama),
               organisasi_id = COALESCE(r.organisasi_id, uj.organisasi_id)
          FROM %1$I.user_jabatan uj
          LEFT JOIN %1$I.jabatan j ON j.jabatan_id = uj.jabatan_id
          LEFT JOIN %1$I.organisasi o ON o.organisasi_id = uj.organisasi_id
         WHERE r.user_jabatan_id IS NULL
           AND uj.active = 1
           AND uj.user_id = r.created_by
           AND (
                (r.organisasi_id IS NOT NULL AND uj.organisasi_id = r.organisasi_id)
                OR uj.is_primary = 1
           )
    $sql$, v_schema);
    GET DIAGNOSTICS v_backfill = ROW_COUNT;

    EXECUTE format($sql$
        UPDATE %1$I.request r
           SET user_id = sub.user_id,
               user_jabatan_id = sub.user_jabatan_id,
               jabatan_id = sub.jabatan_id,
               jabatan_nama = sub.jabatan_nama,
               organisasi_nama = sub.organisasi_nama,
               organisasi_id = COALESCE(r.organisasi_id, sub.organisasi_id)
          FROM (
                SELECT DISTINCT ON (r2.request_id)
                       r2.request_id,
                       uj.user_id,
                       uj.user_jabatan_id,
                       uj.jabatan_id,
                       uj.organisasi_id,
                       COALESCE(NULLIF(trim(uj.jabatan_nama), ''), j.jabatan_nama) AS jabatan_nama,
                       COALESCE(NULLIF(trim(uj.organisasi_nama), ''), o.organisasi_nama) AS organisasi_nama
                  FROM %1$I.request r2
                  JOIN %1$I.user_jabatan uj ON uj.user_id = r2.created_by AND uj.active = 1
                  LEFT JOIN %1$I.jabatan j ON j.jabatan_id = uj.jabatan_id
                  LEFT JOIN %1$I.organisasi o ON o.organisasi_id = uj.organisasi_id
                 WHERE r2.user_jabatan_id IS NULL
                 ORDER BY r2.request_id, uj.is_primary DESC, uj.user_jabatan_id
          ) sub
         WHERE r.request_id = sub.request_id
           AND r.user_jabatan_id IS NULL
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %1$I.request SET user_id = created_by WHERE user_id IS NULL AND created_by IS NOT NULL
    $sql$, v_schema);

    -- FK (SET NULL agar data lama aman)
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_request_user'
          AND conrelid = to_regclass(format('%I.request', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.request ADD CONSTRAINT fk_request_user
             FOREIGN KEY (user_id) REFERENCES %I.fw_users(user_id)
             ON UPDATE CASCADE ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_request_user_jabatan'
          AND conrelid = to_regclass(format('%I.request', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.request ADD CONSTRAINT fk_request_user_jabatan
             FOREIGN KEY (user_jabatan_id) REFERENCES %I.user_jabatan(user_jabatan_id)
             ON UPDATE CASCADE ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_request_jabatan'
          AND conrelid = to_regclass(format('%I.request', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.request ADD CONSTRAINT fk_request_jabatan
             FOREIGN KEY (jabatan_id) REFERENCES %I.jabatan(jabatan_id)
             ON UPDATE CASCADE ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_request_user_jabatan ON %I.request (user_jabatan_id)', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_request_user ON %I.request (user_id)', v_schema);

    -- RBAC picklist jabatan: request + request-edit
    FOREACH v_mod IN ARRAY ARRAY['request', 'request-edit'] LOOP
        INSERT INTO fw_actions (module_id, action_id, option, action, description, log, created_at, updated_at)
        VALUES (
            v_mod, 'user_jabatan_list', 'user_jabatan', 'list',
            'Daftar penempatan jabatan aktif (Unit Pemohon)', 0, NOW(), NOW()
        )
        ON CONFLICT DO NOTHING;

        INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, v_mod, 'user_jabatan_list', NOW(), NOW()
          FROM fw_groups g
         WHERE g.group_id IN ('developer', 'unit-pemohon', 'approver', 'tim-pengadaan', 'executive')
           AND EXISTS (
               SELECT 1 FROM fw_actions a
                WHERE a.module_id = v_mod AND a.action_id = 'user_jabatan_list'
           )
           AND NOT EXISTS (
               SELECT 1 FROM fw_group_has_actions x
                WHERE x.group_id = g.group_id AND x.module_id = v_mod AND x.action_id = 'user_jabatan_list'
           );
    END LOOP;

    RAISE NOTICE '388: request snapshot pengusul siap; backfill ≈ %; schema %.', v_backfill, v_schema;
END $$;
