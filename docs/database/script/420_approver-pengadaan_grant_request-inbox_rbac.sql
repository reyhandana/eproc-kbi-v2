-- =============================================================================
-- 420 — RBAC approver-pengadaan: modul request-inbox (baca saja, tanpa buat paket)
--
-- Grant: data_list, inbox_list, inbox_get, user_jabatan_list
-- Tidak: inbox_mark_ready (operasional tim pengadaan)
-- Tidak: procurement-paket-edit (tombol Buat Paket di UI memakai RBAC modul itu)
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten. Eksekusi setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/420_approver-pengadaan_grant_request-inbox_rbac.sql
-- Setelah sukses: login ulang agar menu/izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text := 'approver-pengadaan';
    v_mid text := 'request-inbox';
    v_proc_edit text := 'procurement-paket-edit';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format('SET search_path TO %I', v_schema);

    IF NOT EXISTS (SELECT 1 FROM fw_groups WHERE group_id = v_gid) THEN
        RAISE EXCEPTION 'Grup % belum ada — jalankan skrip 412 terlebih dahulu.', v_gid;
    END IF;

    INSERT INTO fw_group_has_modules (group_id, module_id, created_at, updated_at)
    SELECT v_gid, v_mid, NOW(), NOW()
    WHERE EXISTS (SELECT 1 FROM fw_modules WHERE module_id = v_mid)
    ON CONFLICT (group_id, module_id) DO NOTHING;

    INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
    SELECT v_gid, v_mid, a.action_id, NOW(), NOW()
    FROM fw_actions a
    WHERE a.module_id = v_mid
      AND a.action_id IN ('data_list', 'inbox_list', 'inbox_get', 'user_jabatan_list')
    ON CONFLICT (group_id, module_id, action_id) DO NOTHING;

    DELETE FROM fw_group_has_actions
    WHERE group_id = v_gid
      AND module_id = v_mid
      AND action_id = 'inbox_mark_ready';

    DELETE FROM fw_group_has_actions
    WHERE group_id = v_gid
      AND module_id = v_proc_edit;

    DELETE FROM fw_group_has_modules
    WHERE group_id = v_gid
      AND module_id = v_proc_edit;

    RAISE NOTICE '420: % — request-inbox (baca); tanpa mark_ready & tanpa %.',
        v_gid, v_proc_edit;
END $$;
