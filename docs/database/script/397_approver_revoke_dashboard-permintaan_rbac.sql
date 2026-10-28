-- =============================================================================
-- 397 — RBAC approver: cabut modul dashboard-permintaan + sesuaikan first-load
--
-- Perubahan:
--   1) Cabut grant modul/action `dashboard-permintaan` dari grup `approver`
--   2) Bila `meta.first_load_module` approver masih `dashboard-permintaan` → `request-approval`
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: DELETE idempotent; UPDATE first-load hanya bila nilai lama cocok.
-- Eksekusi manual setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/397_approver_revoke_dashboard-permintaan_rbac.sql
-- Setelah sukses: login ulang agar boot RBAC + first_load terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text := 'approver';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    -- ── Cabut dashboard-permintaan dari approver ──
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE group_id = %L
          AND module_id = 'dashboard-permintaan'
        $sql$,
        v_schema, v_gid
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE group_id = %L
          AND module_id = 'dashboard-permintaan'
        $sql$,
        v_schema, v_gid
    );

    -- ── First-load: hindari tab modul yang tidak lagi diizinkan ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'request-approval'),
            updated_at = NOW()
        WHERE group_id = %L
          AND NULLIF(trim(meta->>'first_load_module'), '') = 'dashboard-permintaan'
        $sql$,
        v_schema, v_gid
    );

    RAISE NOTICE '397: approver — dashboard-permintaan dicabut; first_load dashboard-permintaan → request-approval (schema %).', v_schema;
END $$;
