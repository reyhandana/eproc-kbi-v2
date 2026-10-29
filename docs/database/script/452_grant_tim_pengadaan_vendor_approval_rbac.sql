-- =============================================================================
-- 452 — RBAC tim-pengadaan: modul Onboarding Penyedia (vendor-approval)
--
-- Grant penuh modul vendor-approval (semua fw_actions) ke grup tim-pengadaan.
-- Selaras SPEC vendor-approval (aktor tim-pengadaan); approver tetap tanpa grant (399).
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: ON CONFLICT DO NOTHING.
-- Eksekusi setelah konfirmasi user:
--   ./script/run-pg-sql.sh docs/database/script/452_grant_tim_pengadaan_vendor_approval_rbac.sql
-- Setelah sukses: login ulang agar menu dan izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text := 'tim-pengadaan';
    v_mid text := 'vendor-approval';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %2$L, %3$L, NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
          AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = %3$L)
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_mid
    );

    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = %3$L
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_mid
    );

    RAISE NOTICE '452: % — grant vendor-approval (Onboarding Penyedia) selesai (schema %).', v_gid, v_schema;
END $$;
