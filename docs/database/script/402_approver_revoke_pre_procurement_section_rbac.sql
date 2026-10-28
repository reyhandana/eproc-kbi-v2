-- =============================================================================
-- 402 — RBAC approver: cabut semua modul section Pre Procurement
--
-- Section sidebar = segmen ke-2 kolom fw_modules.menu = "Pre Procurement"
-- (contoh path: 010;Pre Procurement;ti ti-inbox/).
--
-- Perubahan:
--   1) Cabut grant modul/action approver untuk setiap module_id di section itu
--   2) Bila first_load_module approver menunjuk modul yang dicabut → request-approval
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: DELETE idempotent; UPDATE first-load hanya bila cocok.
-- Eksekusi manual setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/402_approver_revoke_pre_procurement_section_rbac.sql
-- Setelah sukses: login ulang agar menu dan izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text := 'approver';
    v_removed int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions a
        WHERE a.group_id = %L
          AND EXISTS (
              SELECT 1
              FROM %I.fw_modules m
              WHERE m.module_id = a.module_id
                AND split_part(m.menu, ';', 2) ILIKE 'Pre Procurement'
          )
        $sql$,
        v_schema, v_gid, v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules g
        WHERE g.group_id = %L
          AND EXISTS (
              SELECT 1
              FROM %I.fw_modules m
              WHERE m.module_id = g.module_id
                AND split_part(m.menu, ';', 2) ILIKE 'Pre Procurement'
          )
        $sql$,
        v_schema, v_gid, v_schema
    );
    GET DIAGNOSTICS v_removed = ROW_COUNT;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'request-approval'),
            updated_at = NOW()
        WHERE group_id = %L
          AND NULLIF(trim(meta->>'first_load_module'), '') IN (
              SELECT m.module_id
              FROM %I.fw_modules m
              WHERE split_part(m.menu, ';', 2) ILIKE 'Pre Procurement'
          )
        $sql$,
        v_schema, v_gid, v_schema
    );

    RAISE NOTICE '402: approver — % baris modul Pre Procurement dicabut (schema %).', v_removed, v_schema;
END $$;
