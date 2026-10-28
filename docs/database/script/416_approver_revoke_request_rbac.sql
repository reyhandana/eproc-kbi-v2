-- =============================================================================
-- 416 — RBAC approver: cabut modul request (daftar PR)
--
-- Approver tetap punya request-approval (inbox) dan request-view (detail).
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten. Eksekusi setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/416_approver_revoke_request_rbac.sql
-- Setelah sukses: login ulang agar menu/izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text := 'approver';
    v_mid text := 'request';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE group_id = %L
          AND module_id = %L
        $sql$,
        v_schema, v_gid, v_mid
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE group_id = %L
          AND module_id = %L
        $sql$,
        v_schema, v_gid, v_mid
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'request-approval'),
            updated_at = NOW()
        WHERE group_id = %L
          AND NULLIF(trim(meta->>'first_load_module'), '') = %L
        $sql$,
        v_schema, v_gid, v_mid
    );

    RAISE NOTICE '416: approver — modul request dicabut (schema %).', v_schema;
END $$;
