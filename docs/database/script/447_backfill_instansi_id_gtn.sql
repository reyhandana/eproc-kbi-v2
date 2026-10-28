-- =============================================================================
-- 447 — Backfill: instansi_id yang masih UUID tenant konfigurasi → instansi GTN
--
-- Schema: DB_PG_SCHEMA di apps/api/.env (default eproc)
-- GTN (PT Grahatama): a19e0300-0000-4000-8000-000000000001
-- Tenant konfigurasi (meta / instansi.tenant_id): a19e0000-0000-4000-8000-000000000001
--
-- Prasyarat: baris instansi GTN ada (skrip 354). Idempoten.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/447_backfill_instansi_id_gtn.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_old uuid := 'a19e0000-0000-4000-8000-000000000001';
    v_gtn uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_tbl text;
    v_n int;
    v_total int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF NOT EXISTS (SELECT 1 FROM instansi WHERE instansi_id = v_gtn) THEN
        RAISE EXCEPTION 'Instansi GTN % belum ada. Jalankan 354_reset_instansi_grahatama.sql dulu.', v_gtn;
    END IF;

    FOR v_tbl IN
        SELECT c.table_name
          FROM information_schema.columns c
         WHERE c.table_schema = v_schema
           AND c.column_name = 'instansi_id'
           AND c.table_name NOT IN ('instansi')
           AND c.table_name NOT LIKE 'fw\_%'
         ORDER BY c.table_name
    LOOP
        EXECUTE format(
            'UPDATE %I.%I SET instansi_id = $1 WHERE instansi_id = $2',
            v_schema, v_tbl
        ) USING v_gtn, v_old;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        IF v_n > 0 THEN
            v_total := v_total + v_n;
            RAISE NOTICE '447: %.% — % baris instansi_id diperbarui ke GTN.', v_schema, v_tbl, v_n;
        END IF;
    END LOOP;

    RAISE NOTICE '447: selesai — total % baris diperbarui (schema %).', v_total, v_schema;
END $$;
