-- =============================================================================
-- 405 — Dewi: keluar grup unit-pemohon saja (tetap executive + approver)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default: eproc)
-- Catatan: skrip awal juga menghapus approver; gunakan 406 bila perlu kembalikan approver.
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   bash script/run-pg-sql.sh docs/database/script/405_dewi_remove_shared_budi_groups.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_uid text;
    v_del int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    SELECT user_id INTO v_uid
      FROM fw_users
     WHERE lower(username) = 'dewi'
     LIMIT 1;

    IF v_uid IS NULL THEN
        RAISE NOTICE '405: user dewi tidak ditemukan — lewati.';
        RETURN;
    END IF;

    DELETE FROM fw_group_has_users
     WHERE user_id = v_uid
       AND group_id = 'unit-pemohon';
    GET DIAGNOSTICS v_del = ROW_COUNT;

    RAISE NOTICE '405: schema % — dewi (%): % baris unit-pemohon dihapus.',
        v_schema, v_uid, v_del;
END $$;
