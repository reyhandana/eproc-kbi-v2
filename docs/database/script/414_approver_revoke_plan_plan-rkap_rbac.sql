-- =============================================================================
-- 414 — RBAC approver: cabut modul plan dan plan-rkap
--
-- Approver tetap punya plan-approval (inbox persetujuan RUP); tidak akses
-- daftar RUP (plan) maupun rencana anggaran (plan-rkap).
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten. Eksekusi setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/414_approver_revoke_plan_plan-rkap_rbac.sql
-- Setelah sukses: login ulang agar menu/izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text := 'approver';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE group_id = %L
          AND module_id IN ('plan', 'plan-rkap')
        $sql$,
        v_schema, v_gid
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE group_id = %L
          AND module_id IN ('plan', 'plan-rkap')
        $sql$,
        v_schema, v_gid
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'plan-approval'),
            updated_at = NOW()
        WHERE group_id = %L
          AND NULLIF(trim(meta->>'first_load_module'), '') IN ('plan', 'plan-rkap')
        $sql$,
        v_schema, v_gid
    );

    RAISE NOTICE '414: approver — plan & plan-rkap dicabut (schema %).', v_schema;
END $$;
