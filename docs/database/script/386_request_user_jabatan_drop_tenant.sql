-- =============================================================================
-- 386 — Request: konteks user_jabatan_id, hapus tenant_id dari tabel request*
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 090 (user_jabatan), tabel request (114+)
--
-- Idempoten sejauh mungkin (IF EXISTS / cek kolom).
-- Eksekusi manual (konfirmasi user):
--   ./script/run-pg-sql.sh docs/database/script/386_request_user_jabatan_drop_tenant.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_backfill int := 0;
    v_orphan int := 0;
    v_tbl text;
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

    -- ── request.user_jabatan_id ──
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'request' AND column_name = 'user_jabatan_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.request ADD COLUMN user_jabatan_id UUID', v_schema);
    END IF;

    -- Backfill: cocokkan organisasi + pembuat; fallback primary / jabatan aktif pertama pembuat
    EXECUTE format($sql$
        UPDATE %1$I.request r
           SET user_jabatan_id = uj.user_jabatan_id
          FROM %1$I.user_jabatan uj
         WHERE r.user_jabatan_id IS NULL
           AND uj.active = 1
           AND uj.user_id = r.created_by
           AND (
                (r.organisasi_id IS NOT NULL AND uj.organisasi_id = r.organisasi_id)
                OR (r.organisasi_id IS NULL AND r.unit_id IS NOT NULL AND uj.organisasi_kode = r.unit_id)
           )
    $sql$, v_schema);
    GET DIAGNOSTICS v_backfill = ROW_COUNT;

    EXECUTE format($sql$
        UPDATE %1$I.request r
           SET user_jabatan_id = uj.user_jabatan_id
          FROM %1$I.user_jabatan uj
         WHERE r.user_jabatan_id IS NULL
           AND uj.active = 1
           AND uj.user_id = r.created_by
           AND uj.is_primary = 1
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %1$I.request r
           SET user_jabatan_id = sub.user_jabatan_id
          FROM (
                SELECT DISTINCT ON (r2.request_id)
                       r2.request_id,
                       uj.user_jabatan_id
                  FROM %1$I.request r2
                  JOIN %1$I.user_jabatan uj ON uj.user_id = r2.created_by AND uj.active = 1
                 WHERE r2.user_jabatan_id IS NULL
                 ORDER BY r2.request_id, uj.user_jabatan_id
          ) sub
         WHERE r.request_id = sub.request_id
           AND r.user_jabatan_id IS NULL
    $sql$, v_schema);

    SELECT COUNT(*)::int INTO v_orphan FROM request WHERE user_jabatan_id IS NULL;
    IF v_orphan > 0 THEN
        RAISE NOTICE '386: % baris request tanpa user_jabatan_id (perbaiki manual sebelum NOT NULL).', v_orphan;
    ELSE
        EXECUTE format(
            'ALTER TABLE %I.request ALTER COLUMN user_jabatan_id SET NOT NULL',
            v_schema
        );
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
             WHERE conname = 'fk_request_user_jabatan'
               AND conrelid = to_regclass(format('%I.request', v_schema))
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.request ADD CONSTRAINT fk_request_user_jabatan
                 FOREIGN KEY (user_jabatan_id) REFERENCES %I.user_jabatan(user_jabatan_id)',
                v_schema, v_schema
            );
        END IF;
    END IF;

    -- ── Indeks nomor & status: tenant → organisasi ──
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_usulan_tenant_nomor', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_usulan_tenant_status', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_usulan_tenant_unit', v_schema);
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_request_organisasi_nomor ON %I.request (organisasi_id, request_nomor)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_request_organisasi_status ON %I.request (organisasi_id, request_status)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_request_user_jabatan ON %I.request (user_jabatan_id)',
        v_schema
    );

    -- ── DROP tenant_id (anak dulu, header terakhir) ──
    FOR v_tbl IN SELECT unnest(ARRAY[
        'request_detail', 'request_lingkup', 'request_lingkup_item',
        'request_dokumen', 'request_tim', 'request_vendor', 'request'
    ]) LOOP
        IF to_regclass(format('%I.%I', v_schema, v_tbl)) IS NULL THEN
            CONTINUE;
        END IF;
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'tenant_id'
        ) THEN
            EXECUTE format('ALTER TABLE %I.%I DROP COLUMN tenant_id', v_schema, v_tbl);
        END IF;
    END LOOP;

    -- ── RBAC: user_jabatan_list di modul request ──
    INSERT INTO fw_actions (module_id, action_id, option, action, description, log, created_at, updated_at)
    VALUES
        ('request', 'user_jabatan_list', 'user_jabatan', 'list', 'Daftar penempatan jabatan aktif untuk konteks modul', 0, NOW(), NOW())
    ON CONFLICT DO NOTHING;

    INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
    SELECT g.group_id, 'request', 'user_jabatan_list', NOW(), NOW()
      FROM fw_groups g
     WHERE g.group_id IN ('developer', 'unit-pemohon', 'approver', 'tim-pengadaan', 'executive')
       AND EXISTS (SELECT 1 FROM fw_actions a WHERE a.action_id = 'user_jabatan_list' AND a.module_id = 'request')
    ON CONFLICT DO NOTHING;

    RAISE NOTICE '386: backfill awal % baris; orphan request tanpa jabatan: %.', v_backfill, v_orphan;
END $$;
