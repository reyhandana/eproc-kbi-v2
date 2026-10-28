-- =============================================================================
-- 444 — tenant_id → instansi_id (posisi kolom tetap: RENAME, bukan ADD+DROP)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 386 (request*), 437 (plan*), 395 (user_jabatan), 443 (paket*)
--
-- Pengecualian:
--   instansi — PK instansi_id; tenant_id tetap (tenant konfigurasi MD / flags)
--   Tabel yang sudah punya instansi_id + tenant_id — tenant_id di-DROP
--
-- Backfill nilai (UUID instansi, bukan tenant konfigurasi):
--   1) Join induk: paket_id, contract_id, vendor_id, paket_tahap_id, …
--   2) Fallback: DISTINCT ON (tenant_id) dari tabel instansi
--
-- Idempoten sejauh mungkin. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/443_paket_drop_tenant_add_instansi.sql
--   ./script/run-pg-sql.sh docs/database/script/444_tenant_id_to_instansi_id_bulk.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tbl text;
    v_orphan int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.instansi', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel instansi belum ada.';
    END IF;

    -- Trigger bobot masih baca tenant_id; matikan dulu agar RENAME tidak meledak.
    IF to_regclass(format('%I.vendor_performance_criterion', v_schema)) IS NOT NULL THEN
        BEGIN
            EXECUTE format('ALTER TABLE %I.vendor_performance_criterion DISABLE TRIGGER trg_vendor_perf_weight_sum', v_schema);
        EXCEPTION WHEN OTHERS THEN
            RAISE NOTICE '444: tidak bisa disable trg_vendor_perf_weight_sum: %', SQLERRM;
        END;
    END IF;

    -- ── Struktur: sudah punya instansi_id — buang tenant_id ──
    FOR v_tbl IN SELECT unnest(ARRAY[
        'jabatan', 'organisasi', 'user_instansi', 'instansi_level'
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

    -- instansi: jangan rename/drop tenant_id (config_tenant_id runtime)

    -- ── vendor (header dulu) ──
    IF to_regclass('vendor') IS NOT NULL AND EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'vendor' AND column_name = 'tenant_id'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'vendor' AND column_name = 'instansi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.vendor RENAME COLUMN tenant_id TO instansi_id', v_schema);
        EXECUTE format($sql$
            UPDATE %1$I.vendor t
               SET instansi_id = m.instansi_id
              FROM (
                    SELECT DISTINCT ON (i.tenant_id) i.tenant_id, i.instansi_id
                      FROM %1$I.instansi i
                     WHERE i.tenant_id IS NOT NULL
                     ORDER BY i.tenant_id, i.instansi_id
              ) m
             WHERE t.instansi_id = m.tenant_id
        $sql$, v_schema);
    END IF;

    FOR v_tbl IN SELECT unnest(ARRAY[
        'vendor_alamat', 'vendor_bank', 'vendor_blacklist', 'vendor_blast', 'vendor_detail',
        'vendor_dokumen', 'vendor_pengalaman', 'vendor_pengurus', 'vendor_riwayat', 'vendor_skor',
        'vendor_tiket', 'vendor_user', 'vendor_verifikasi', 'vendor_performance_review',
        'vendor_performance_scores'
    ]) LOOP
        IF to_regclass(v_tbl) IS NULL THEN
            CONTINUE;
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'tenant_id'
        ) THEN
            CONTINUE;
        END IF;
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'instansi_id'
        ) THEN
            EXECUTE format('ALTER TABLE %I.%I DROP COLUMN tenant_id', v_schema, v_tbl);
            CONTINUE;
        END IF;
        EXECUTE format('ALTER TABLE %I.%I RENAME COLUMN tenant_id TO instansi_id', v_schema, v_tbl);
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'vendor_id'
        ) THEN
            EXECUTE format($sql$
                UPDATE %1$I.%2$I c
                   SET instansi_id = v.instansi_id
                  FROM %1$I.vendor v
                 WHERE c.vendor_id = v.vendor_id
                   AND v.instansi_id IS NOT NULL
            $sql$, v_schema, v_tbl);
        ELSE
            EXECUTE format($sql$
                UPDATE %1$I.%2$I t
                   SET instansi_id = m.instansi_id
                  FROM (
                        SELECT DISTINCT ON (i.tenant_id) i.tenant_id, i.instansi_id
                          FROM %1$I.instansi i
                         WHERE i.tenant_id IS NOT NULL
                         ORDER BY i.tenant_id, i.instansi_id
                  ) m
                 WHERE t.instansi_id = m.tenant_id
            $sql$, v_schema, v_tbl);
        END IF;
    END LOOP;

    -- vendor_performance_criterion — master per tenant → instansi map
    IF to_regclass('vendor_performance_criterion') IS NOT NULL AND EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'vendor_performance_criterion' AND column_name = 'tenant_id'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'vendor_performance_criterion' AND column_name = 'instansi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_criterion RENAME COLUMN tenant_id TO instansi_id', v_schema);
        EXECUTE format($sql$
            UPDATE %1$I.vendor_performance_criterion t
               SET instansi_id = m.instansi_id
              FROM (
                    SELECT DISTINCT ON (i.tenant_id) i.tenant_id, i.instansi_id
                      FROM %1$I.instansi i
                     ORDER BY i.tenant_id, i.instansi_id
              ) m
             WHERE t.instansi_id = m.tenant_id
        $sql$, v_schema);
    END IF;

    -- ── contract (header dari paket bila ada) ──
    IF to_regclass('contract') IS NOT NULL AND EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'contract' AND column_name = 'tenant_id'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'contract' AND column_name = 'instansi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.contract RENAME COLUMN tenant_id TO instansi_id', v_schema);
        EXECUTE format($sql$
            UPDATE %1$I.contract c
               SET instansi_id = p.instansi_id
              FROM %1$I.paket p
             WHERE c.paket_id = p.paket_id
               AND p.instansi_id IS NOT NULL
        $sql$, v_schema);
        EXECUTE format($sql$
            UPDATE %1$I.contract t
               SET instansi_id = m.instansi_id
              FROM (
                    SELECT DISTINCT ON (i.tenant_id) i.tenant_id, i.instansi_id
                      FROM %1$I.instansi i
                     ORDER BY i.tenant_id, i.instansi_id
              ) m
             WHERE t.instansi_id = m.tenant_id
               AND t.instansi_id IS NOT NULL
        $sql$, v_schema);
    END IF;

    FOR v_tbl IN SELECT unnest(ARRAY[
        'contract_amendment', 'contract_document', 'contract_item', 'contract_legal',
        'contract_milestone', 'contract_payment_term', 'contract_version', 'contract_warranty',
        'agreement', 'bast', 'kick_off', 'po_spk', 'payment_request', 'payment_term_requirement',
        'payment_transaction', 'handover_inspection', 'handover_item', 'handover_request',
        'inspection_finding', 'progress_report', 'progress_verification', 'warranty_claim'
    ]) LOOP
        IF to_regclass(v_tbl) IS NULL THEN
            CONTINUE;
        END IF;
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'tenant_id'
        ) THEN
            CONTINUE;
        END IF;
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'instansi_id'
        ) THEN
            EXECUTE format('ALTER TABLE %I.%I DROP COLUMN tenant_id', v_schema, v_tbl);
            CONTINUE;
        END IF;
        EXECUTE format('ALTER TABLE %I.%I RENAME COLUMN tenant_id TO instansi_id', v_schema, v_tbl);
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'contract_id'
        ) THEN
            EXECUTE format($sql$
                UPDATE %1$I.%2$I c
                   SET instansi_id = k.instansi_id
                  FROM %1$I.contract k
                 WHERE c.contract_id = k.contract_id
                   AND k.instansi_id IS NOT NULL
            $sql$, v_schema, v_tbl);
        ELSE
            EXECUTE format($sql$
                UPDATE %1$I.%2$I t
                   SET instansi_id = m.instansi_id
                  FROM (
                        SELECT DISTINCT ON (i.tenant_id) i.tenant_id, i.instansi_id
                          FROM %1$I.instansi i
                         ORDER BY i.tenant_id, i.instansi_id
                  ) m
                 WHERE t.instansi_id = m.tenant_id
            $sql$, v_schema, v_tbl);
        END IF;
    END LOOP;

    -- ── Master data (md_*), workflow, portal, katalog, dll. — map tenant → instansi ──
    FOR v_tbl IN
        SELECT c.table_name
          FROM information_schema.columns c
         WHERE c.table_schema = v_schema
           AND c.column_name = 'tenant_id'
           AND c.table_name NOT LIKE 'fw\_%'
           AND c.table_name <> 'instansi'
         ORDER BY c.table_name
    LOOP
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'instansi_id'
        ) THEN
            EXECUTE format('ALTER TABLE %I.%I DROP COLUMN IF EXISTS tenant_id', v_schema, v_tbl);
            CONTINUE;
        END IF;

        EXECUTE format('ALTER TABLE %I.%I RENAME COLUMN tenant_id TO instansi_id', v_schema, v_tbl);

        IF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'paket_id'
        ) AND to_regclass('paket') IS NOT NULL THEN
            EXECUTE format($sql$
                UPDATE %1$I.%2$I c
                   SET instansi_id = p.instansi_id
                  FROM %1$I.paket p
                 WHERE c.paket_id = p.paket_id
                   AND p.instansi_id IS NOT NULL
            $sql$, v_schema, v_tbl);
        ELSIF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'paket_tahap_id'
        ) AND to_regclass('paket_tahap') IS NOT NULL THEN
            EXECUTE format($sql$
                UPDATE %1$I.%2$I c
                   SET instansi_id = p.instansi_id
                  FROM %1$I.paket_tahap pt
                  JOIN %1$I.paket p ON p.paket_id = pt.paket_id
                 WHERE c.paket_tahap_id = pt.paket_tahap_id
                   AND p.instansi_id IS NOT NULL
            $sql$, v_schema, v_tbl);
        ELSIF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'vendor_id'
        ) AND v_tbl <> 'vendor'
           AND to_regclass('vendor') IS NOT NULL THEN
            EXECUTE format($sql$
                UPDATE %1$I.%2$I c
                   SET instansi_id = v.instansi_id
                  FROM %1$I.vendor v
                 WHERE c.vendor_id = v.vendor_id
                   AND v.instansi_id IS NOT NULL
            $sql$, v_schema, v_tbl);
        ELSIF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'contract_id'
        ) AND to_regclass('contract') IS NOT NULL THEN
            EXECUTE format($sql$
                UPDATE %1$I.%2$I c
                   SET instansi_id = k.instansi_id
                  FROM %1$I.contract k
                 WHERE c.contract_id = k.contract_id
                   AND k.instansi_id IS NOT NULL
            $sql$, v_schema, v_tbl);
        ELSIF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = v_tbl AND column_name = 'berita_id'
        ) AND v_tbl <> 'berita'
           AND to_regclass('berita') IS NOT NULL THEN
            EXECUTE format($sql$
                UPDATE %1$I.%2$I c
                   SET instansi_id = b.instansi_id
                  FROM %1$I.berita b
                 WHERE c.berita_id = b.berita_id
                   AND b.instansi_id IS NOT NULL
            $sql$, v_schema, v_tbl);
        ELSE
            EXECUTE format($sql$
                UPDATE %1$I.%2$I t
                   SET instansi_id = m.instansi_id
                  FROM (
                        SELECT DISTINCT ON (i.tenant_id) i.tenant_id, i.instansi_id
                          FROM %1$I.instansi i
                         ORDER BY i.tenant_id, i.instansi_id
                  ) m
                 WHERE t.instansi_id = m.tenant_id
            $sql$, v_schema, v_tbl);
        END IF;
    END LOOP;

    -- FK instansi (best-effort, idempoten)
    FOR v_tbl IN
        SELECT c.table_name
          FROM information_schema.columns c
         WHERE c.table_schema = v_schema
           AND c.column_name = 'instansi_id'
           AND c.table_name <> 'instansi'
         ORDER BY c.table_name
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
             WHERE conname = format('fk_%s_instansi', v_tbl)
               AND conrelid = to_regclass(format('%I.%I', v_schema, v_tbl))
        ) THEN
            BEGIN
                EXECUTE format(
                    'ALTER TABLE %I.%I ADD CONSTRAINT fk_%I_instansi
                     FOREIGN KEY (instansi_id) REFERENCES %I.instansi(instansi_id) NOT VALID',
                    v_schema, v_tbl, v_tbl, v_schema
                );
            EXCEPTION WHEN OTHERS THEN
                RAISE NOTICE '444: lewati FK fk_% instansi: %', v_tbl, SQLERRM;
            END;
        END IF;
    END LOOP;

    SELECT COUNT(DISTINCT table_name)::int INTO v_orphan
      FROM information_schema.columns
     WHERE table_schema = v_schema
       AND column_name = 'tenant_id'
       AND table_name NOT LIKE 'fw\_%'
       AND table_name <> 'instansi';

    -- Fungsi trigger mengikuti kolom instansi_id (setelah RENAME).
    EXECUTE format($sql$
        CREATE OR REPLACE FUNCTION %I.fn_vendor_perf_weight_sum()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $fn$
        DECLARE
            v_instansi uuid;
            v_sum numeric;
        BEGIN
            v_instansi := COALESCE(NEW.instansi_id, OLD.instansi_id);
            SELECT COALESCE(SUM(criterion_bobot), 0) INTO v_sum
              FROM %I.vendor_performance_criterion
             WHERE instansi_id = v_instansi AND criterion_aktif IS TRUE;
            IF v_sum <> 0 AND abs(v_sum - 100) > 0.001 THEN
                RAISE EXCEPTION 'Bobot indikator aktif harus berjumlah 100 persen.';
            END IF;
            RETURN NULL;
        END;
        $fn$
    $sql$, v_schema, v_schema);

    IF to_regclass(format('%I.vendor_performance_criterion', v_schema)) IS NOT NULL THEN
        EXECUTE format('ALTER TABLE %I.vendor_performance_criterion ENABLE TRIGGER trg_vendor_perf_weight_sum', v_schema);
    END IF;

    IF v_orphan > 0 THEN
        RAISE NOTICE '444: masih ada % tabel dengan tenant_id (selain instansi) — periksa manual.', v_orphan;
    ELSE
        RAISE NOTICE '444: selesai; tenant_id hanya tersisa di instansi (config).';
    END IF;
END $$;
