-- =============================================================================
-- 417 — RBAC approver & executive: grant modul katalog-marketplace
--
-- Browse marketplace e-katalog (baca); selaras unit-pemohon / tim-pengadaan.
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten. Eksekusi setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/417_approver_executive_grant_katalog-marketplace_rbac.sql
-- Setelah sukses: login ulang agar menu/izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mid text := 'katalog-marketplace';
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format('SET search_path TO %I', v_schema);

    FOREACH v_gid IN ARRAY ARRAY['approver', 'executive']
    LOOP
        INSERT INTO fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT v_gid, v_mid, NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM fw_groups WHERE group_id = v_gid)
          AND EXISTS (SELECT 1 FROM fw_modules WHERE module_id = v_mid)
        ON CONFLICT (group_id, module_id) DO NOTHING;

        INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v_gid, a.module_id, a.action_id, NOW(), NOW()
        FROM fw_actions a
        WHERE a.module_id = v_mid
          AND EXISTS (SELECT 1 FROM fw_groups WHERE group_id = v_gid)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING;
    END LOOP;

    RAISE NOTICE '417: approver & executive — katalog-marketplace diberikan (schema %).', v_schema;
END $$;
