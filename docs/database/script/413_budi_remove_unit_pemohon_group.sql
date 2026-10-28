-- =============================================================================
-- 413 — Cabut user budi dari grup unit-pemohon
--
-- Target PostgreSQL: DB_* / DB_PG_SCHEMA di apps/api/.env (eproc)
-- Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/413_budi_remove_unit_pemohon_group.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_uid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    EXECUTE format('SET search_path TO %I', v_schema);

    SELECT user_id INTO v_uid FROM fw_users WHERE username = 'budi' LIMIT 1;
    IF v_uid IS NULL THEN
        RAISE NOTICE '413: user budi tidak ditemukan — lewati.';
        RETURN;
    END IF;

    DELETE FROM fw_group_has_users
    WHERE group_id = 'unit-pemohon'
      AND user_id = v_uid;

    RAISE NOTICE '413: budi dicabut dari unit-pemohon (schema %).', v_schema;
END $$;
