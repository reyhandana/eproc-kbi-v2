-- =============================================================================
-- 443 — paket*: tenant_id → instansi_id + stempel jabatan (pola request 386 / plan 437)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: tabel paket, organisasi, instansi, user_jabatan
--
-- Header paket: instansi_id, user_jabatan_id, user_id, jabatan_id, snapshot nama
-- Anak paket_*: DROP tenant_id (isolasi lewat paket_id / FK induk)
-- Unique kode: (instansi_id, paket_kode)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/443_paket_drop_tenant_add_instansi.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_orphan int := 0;
    v_backfill int := 0;
    v_tbl text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.paket', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel paket belum ada.';
    END IF;

    -- ── Kolom stempel di header ──
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'paket' AND column_name = 'instansi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.paket ADD COLUMN instansi_id UUID', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'paket' AND column_name = 'user_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.paket ADD COLUMN user_id VARCHAR(50)', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'paket' AND column_name = 'user_jabatan_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.paket ADD COLUMN user_jabatan_id UUID', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'paket' AND column_name = 'jabatan_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.paket ADD COLUMN jabatan_id UUID', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'paket' AND column_name = 'jabatan_nama'
    ) THEN
        EXECUTE format('ALTER TABLE %I.paket ADD COLUMN jabatan_nama TEXT', v_schema);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'paket' AND column_name = 'organisasi_nama'
    ) THEN
        EXECUTE format('ALTER TABLE %I.paket ADD COLUMN organisasi_nama TEXT', v_schema);
    END IF;

    -- instansi_id dari organisasi paket
    IF to_regclass(format('%I.organisasi', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            UPDATE %1$I.paket p
               SET instansi_id = o.instansi_id
              FROM %1$I.organisasi o
             WHERE p.instansi_id IS NULL
               AND p.organisasi_id IS NOT NULL
               AND o.organisasi_id = p.organisasi_id
        $sql$, v_schema);
    END IF;

    -- fallback: tenant_id header = instansi.tenant_id
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'paket' AND column_name = 'tenant_id'
    ) AND to_regclass(format('%I.instansi', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            UPDATE %1$I.paket p
               SET instansi_id = i.instansi_id
              FROM %1$I.instansi i
             WHERE p.instansi_id IS NULL
               AND p.tenant_id = i.tenant_id
        $sql$, v_schema);
    END IF;

    -- Stempel jabatan: organisasi + pembuat, lalu primary, lalu jabatan aktif pertama
    IF to_regclass(format('%I.user_jabatan', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            UPDATE %1$I.paket p
               SET user_jabatan_id = uj.user_jabatan_id,
                   user_id = uj.user_id,
                   jabatan_id = uj.jabatan_id,
                   jabatan_nama = COALESCE(NULLIF(trim(p.jabatan_nama), ''), uj.jabatan_nama),
                   organisasi_nama = COALESCE(NULLIF(trim(p.organisasi_nama), ''), uj.organisasi_nama)
              FROM %1$I.user_jabatan uj
             WHERE p.user_jabatan_id IS NULL
               AND uj.active = 1
               AND uj.user_id = p.created_by
               AND p.organisasi_id IS NOT NULL
               AND uj.organisasi_id = p.organisasi_id
        $sql$, v_schema);
        GET DIAGNOSTICS v_backfill = ROW_COUNT;

        EXECUTE format($sql$
            UPDATE %1$I.paket p
               SET user_jabatan_id = uj.user_jabatan_id,
                   user_id = uj.user_id,
                   jabatan_id = uj.jabatan_id,
                   jabatan_nama = COALESCE(NULLIF(trim(p.jabatan_nama), ''), uj.jabatan_nama),
                   organisasi_nama = COALESCE(NULLIF(trim(p.organisasi_nama), ''), uj.organisasi_nama)
              FROM %1$I.user_jabatan uj
             WHERE p.user_jabatan_id IS NULL
               AND uj.active = 1
               AND uj.user_id = p.created_by
               AND uj.is_primary = 1
        $sql$, v_schema);

        EXECUTE format($sql$
            UPDATE %1$I.paket p
               SET user_jabatan_id = sub.user_jabatan_id,
                   user_id = sub.user_id,
                   jabatan_id = sub.jabatan_id,
                   jabatan_nama = COALESCE(NULLIF(trim(p.jabatan_nama), ''), sub.jabatan_nama),
                   organisasi_nama = COALESCE(NULLIF(trim(p.organisasi_nama), ''), sub.organisasi_nama)
              FROM (
                    SELECT DISTINCT ON (p2.paket_id)
                           p2.paket_id,
                           uj.user_jabatan_id,
                           uj.user_id,
                           uj.jabatan_id,
                           uj.jabatan_nama,
                           uj.organisasi_nama
                      FROM %1$I.paket p2
                      JOIN %1$I.user_jabatan uj ON uj.user_id = p2.created_by AND uj.active = 1
                     WHERE p2.user_jabatan_id IS NULL
                     ORDER BY p2.paket_id, uj.user_jabatan_id
              ) sub
             WHERE p.paket_id = sub.paket_id
               AND p.user_jabatan_id IS NULL
        $sql$, v_schema);
    END IF;

    SELECT COUNT(*)::int INTO v_orphan FROM paket WHERE instansi_id IS NULL;
    IF v_orphan > 0 THEN
        RAISE NOTICE '443: % baris paket tanpa instansi_id — perbaiki manual sebelum NOT NULL.', v_orphan;
    ELSE
        EXECUTE format('ALTER TABLE %I.paket ALTER COLUMN instansi_id SET NOT NULL', v_schema);
    END IF;

    -- FK
    IF v_orphan = 0 AND NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'fk_paket_instansi'
           AND conrelid = to_regclass(format('%I.paket', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket ADD CONSTRAINT fk_paket_instansi
             FOREIGN KEY (instansi_id) REFERENCES %I.instansi(instansi_id)',
            v_schema, v_schema
        );
    END IF;
    IF to_regclass(format('%I.user_jabatan', v_schema)) IS NOT NULL
       AND NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'fk_paket_user_jabatan'
           AND conrelid = to_regclass(format('%I.paket', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket ADD CONSTRAINT fk_paket_user_jabatan
             FOREIGN KEY (user_jabatan_id) REFERENCES %I.user_jabatan(user_jabatan_id)',
            v_schema, v_schema
        );
    END IF;

    -- ── Indeks: tenant → instansi ──
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_paket_tenant_status', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.uk_paket_tenant_kode', v_schema);
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_paket_instansi_status ON %I.paket (instansi_id, paket_status)',
        v_schema
    );
    EXECUTE format(
        'CREATE UNIQUE INDEX IF NOT EXISTS uk_paket_instansi_kode ON %I.paket (instansi_id, paket_kode) WHERE paket_kode IS NOT NULL',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_paket_user_jabatan ON %I.paket (user_jabatan_id)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_paket_organisasi ON %I.paket (organisasi_id)',
        v_schema
    );

    -- Anak: ganti indeks tenant menjadi paket_id
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_paket_detail_tenant', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_paket_tahap_tenant_status', v_schema);
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_paket_tahap_status ON %I.paket_tahap (paket_tahap_status)',
        v_schema
    );
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_paket_item_paket', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_paket_item_paket ON %I.paket_item (paket_id)', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_paket_item_source_item', v_schema);
    IF to_regclass(format('%I.paket_item_source', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS idx_paket_item_source_item ON %I.paket_item_source (paket_item_id)',
            v_schema
        );
    END IF;
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_paket_lingkup_paket', v_schema);
    IF to_regclass(format('%I.paket_lingkup', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS idx_paket_lingkup_paket ON %I.paket_lingkup (paket_id, urutan)',
            v_schema
        );
    END IF;
    EXECUTE format('DROP INDEX IF EXISTS %I.ix_paket_pengumuman_tenant', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.uq_paket_pengumuman_nomor', v_schema);
    IF to_regclass(format('%I.paket_pengumuman', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS ix_paket_pengumuman_paket ON %I.paket_pengumuman (paket_id)',
            v_schema
        );
        EXECUTE format(
            'CREATE UNIQUE INDEX IF NOT EXISTS uq_paket_pengumuman_nomor ON %I.paket_pengumuman (pengumuman_nomor) WHERE pengumuman_nomor IS NOT NULL',
            v_schema
        );
    END IF;
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_paket_persyaratan_paket', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_paket_persyaratan_paket ON %I.paket_persyaratan (paket_id)', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_paket_status_history_paket', v_schema);
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_paket_status_history_paket ON %I.paket_status_history (paket_id)',
        v_schema
    );
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_paket_tim_paket', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_paket_tim_paket ON %I.paket_tim (paket_id)', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_paket_vendor_paket', v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_paket_vendor_paket ON %I.paket_vendor (paket_id)', v_schema);
    EXECUTE format('DROP INDEX IF EXISTS %I.idx_paket_agenda_tenant_mulai', v_schema);
    IF to_regclass(format('%I.paket_agenda', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS idx_paket_agenda_mulai ON %I.paket_agenda (paket_agenda_mulai)',
            v_schema
        );
    END IF;
    EXECUTE format('DROP INDEX IF EXISTS %I.ix_paket_apply_tenant_vendor', v_schema);
    IF to_regclass(format('%I.paket_apply', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'CREATE INDEX IF NOT EXISTS ix_paket_apply_vendor ON %I.paket_apply (vendor_id)',
            v_schema
        );
    END IF;

    -- ── Anak: DROP tenant_id (isolasi lewat paket_id / FK induk, bukan tenant) ──
    FOR v_tbl IN SELECT unnest(ARRAY[
        'paket_apply_dokumen', 'paket_apply', 'paket_agenda', 'paket_item_source',
        'paket_item', 'paket_lingkup', 'paket_pengumuman', 'paket_persyaratan',
        'paket_request', 'paket_status_history', 'paket_tahap', 'paket_tim',
        'paket_vendor', 'paket_dokumen', 'paket_detail'
    ]) LOOP
        IF to_regclass(format('%I.%I', v_schema, v_tbl)) IS NULL THEN
            CONTINUE;
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'tenant_id'
        ) THEN
            CONTINUE;
        END IF;
        EXECUTE format('ALTER TABLE %I.%I DROP COLUMN tenant_id CASCADE', v_schema, v_tbl);
    END LOOP;

    -- Header paket: hapus tenant_id setelah instansi_id terisi
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'paket' AND column_name = 'tenant_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.paket DROP COLUMN tenant_id', v_schema);
    END IF;

    RAISE NOTICE '443: backfill jabatan awal % baris; orphan instansi: %.', v_backfill, v_orphan;
END $$;
