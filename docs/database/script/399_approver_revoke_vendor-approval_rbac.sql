-- =============================================================================
-- 399 — RBAC approver: cabut modul Onboarding Penyedia (vendor-approval)
--
-- Perubahan:
--   Cabut grant modul/action `vendor-approval` dari grup `approver`.
--   (Grup lain — mis. kepatuhan, developer — tidak disentuh.)
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: DELETE idempotent.
-- Eksekusi manual setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/399_approver_revoke_vendor-approval_rbac.sql
-- Setelah sukses: login ulang agar menu dan izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text := 'approver';
    v_mid text := 'vendor-approval';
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

    RAISE NOTICE '399: approver — vendor-approval (Onboarding Penyedia) dicabut (schema %).', v_schema;
END $$;
