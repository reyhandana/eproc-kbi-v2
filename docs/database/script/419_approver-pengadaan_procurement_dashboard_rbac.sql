-- =============================================================================
-- 419 — RBAC approver-pengadaan: Monitoring PR + section Procurement / Stage /
--       Vendor Management / Dashboard
--
-- Grant semua modul aktif yang menu-nya di section:
--   Procurement, Procurement Stage, Vendor Management, Dashboard
-- plus modul request-monitoring (Monitoring PR, section Requisition).
--
-- Tidak mengubah grant Pre Procurement (Review Paket — skrip 412).
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten. Eksekusi setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/419_approver-pengadaan_procurement_dashboard_rbac.sql
-- Setelah sukses: login ulang agar menu/izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text := 'approver-pengadaan';
    v_mod_cnt int := 0;
    v_act_cnt int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format('SET search_path TO %I', v_schema);

    IF NOT EXISTS (SELECT 1 FROM fw_groups WHERE group_id = v_gid) THEN
        RAISE EXCEPTION 'Grup % belum ada — jalankan skrip 412 terlebih dahulu.', v_gid;
    END IF;

    INSERT INTO fw_group_has_modules (group_id, module_id, created_at, updated_at)
    SELECT v_gid, m.module_id, NOW(), NOW()
    FROM fw_modules m
    WHERE m.active = 1
      AND (
          split_part(COALESCE(m.menu, ''), ';', 2) IN (
              'Procurement',
              'Procurement Stage',
              'Vendor Management',
              'Dashboard'
          )
          OR m.module_id = 'request-monitoring'
      )
    ON CONFLICT (group_id, module_id) DO NOTHING;

    GET DIAGNOSTICS v_mod_cnt = ROW_COUNT;

    INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
    SELECT v_gid, a.module_id, a.action_id, NOW(), NOW()
    FROM fw_actions a
    WHERE EXISTS (
        SELECT 1
        FROM fw_modules m
        WHERE m.module_id = a.module_id
          AND m.active = 1
          AND (
              split_part(COALESCE(m.menu, ''), ';', 2) IN (
                  'Procurement',
                  'Procurement Stage',
                  'Vendor Management',
                  'Dashboard'
              )
              OR m.module_id = 'request-monitoring'
          )
    )
    ON CONFLICT (group_id, module_id, action_id) DO NOTHING;

    GET DIAGNOSTICS v_act_cnt = ROW_COUNT;

    RAISE NOTICE '419: % — modul baru %, action baru % (Monitoring PR + 4 section).',
        v_gid, v_mod_cnt, v_act_cnt;
END $$;
