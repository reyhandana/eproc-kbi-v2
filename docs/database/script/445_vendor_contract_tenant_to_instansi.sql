-- =============================================================================
-- 445 — vendor* + contract* (dan turunan): tenant_id → instansi_id
--
-- Schema: DB_PG_SCHEMA di apps/api/.env
-- Tidak menyentuh paket* (migrasi terpisah / agent lain).
--
-- Eksekusi:
--   ./script/run-pg-sql.sh docs/database/script/445_vendor_contract_tenant_to_instansi.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_tbl text;
    v_left int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.instansi', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel instansi belum ada.';
    END IF;

    IF to_regclass('vendor_performance_criterion') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE vendor_performance_criterion DISABLE TRIGGER trg_vendor_perf_weight_sum';
    END IF;

    -- ── vendor (header) ──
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
        'vendor_performance_scores', 'vendor_performance_criterion'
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
        ) AND v_tbl <> 'vendor' THEN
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
                         ORDER BY i.tenant_id, i.instansi_id
                  ) m
                 WHERE t.instansi_id = m.tenant_id
            $sql$, v_schema, v_tbl);
        END IF;
    END LOOP;

    -- ── contract (header) ──
    IF to_regclass('contract') IS NOT NULL AND EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'contract' AND column_name = 'tenant_id'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'contract' AND column_name = 'instansi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.contract RENAME COLUMN tenant_id TO instansi_id', v_schema);
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
             WHERE table_schema = v_schema AND table_name = 'paket' AND column_name = 'instansi_id'
        ) THEN
            EXECUTE format($sql$
                UPDATE %1$I.contract c
                   SET instansi_id = p.instansi_id
                  FROM %1$I.paket p
                 WHERE c.paket_id = p.paket_id
                   AND p.instansi_id IS NOT NULL
            $sql$, v_schema);
        END IF;
        EXECUTE format($sql$
            UPDATE %1$I.contract t
               SET instansi_id = m.instansi_id
              FROM (
                    SELECT DISTINCT ON (i.tenant_id) i.tenant_id, i.instansi_id
                      FROM %1$I.instansi i
                     ORDER BY i.tenant_id, i.instansi_id
              ) m
             WHERE t.instansi_id = m.tenant_id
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

    SELECT COUNT(DISTINCT table_name)::int INTO v_left
      FROM information_schema.columns
     WHERE table_schema = v_schema
       AND column_name = 'tenant_id'
       AND (
            table_name = 'vendor' OR table_name LIKE 'vendor\_%'
            OR table_name = 'contract' OR table_name LIKE 'contract\_%'
            OR table_name IN (
                'agreement', 'bast', 'kick_off', 'po_spk', 'payment_request',
                'payment_term_requirement', 'payment_transaction', 'handover_inspection',
                'handover_item', 'handover_request', 'inspection_finding',
                'progress_report', 'progress_verification', 'warranty_claim'
            )
       );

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

    IF to_regclass('vendor_performance_criterion') IS NOT NULL THEN
        EXECUTE 'ALTER TABLE vendor_performance_criterion ENABLE TRIGGER trg_vendor_perf_weight_sum';
    END IF;

    IF v_left > 0 THEN
        RAISE NOTICE '445: masih % tabel vendor/kontrak dengan tenant_id.', v_left;
    ELSE
        RAISE NOTICE '445: vendor* dan contract* selesai — kolom instansi_id aktif.';
    END IF;
END $$;
