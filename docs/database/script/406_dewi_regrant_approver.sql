-- =============================================================================
-- 406 — Kembalikan grup approver untuk user dewi (tetap tanpa unit-pemohon)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default: eproc)
--
--   bash script/run-pg-sql.sh docs/database/script/406_dewi_regrant_approver.sql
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
    PERFORM set_config('search_path', v_schema || ',public', true);

    SELECT user_id INTO v_uid
      FROM fw_users
     WHERE lower(username) = 'dewi'
     LIMIT 1;

    IF v_uid IS NULL THEN
        RAISE NOTICE '406: user dewi tidak ditemukan — lewati.';
        RETURN;
    END IF;

    INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
    VALUES ('approver', v_uid, NOW(), NOW())
    ON CONFLICT DO NOTHING;

    RAISE NOTICE '406: dewi (%): approver dipastikan ada.', v_uid;
END $$;
