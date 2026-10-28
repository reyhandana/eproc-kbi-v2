-- =============================================================================
-- 412 — Grup approver-pengadaan + RBAC Review Paket
--
-- Perubahan:
--   1) Buat fw_groups.approver-pengadaan (Kepala Divisi Pengadaan)
--   2) Grant procurement-request-approval + approval_get/decide di
--      procurement-paket-view ke approver-pengadaan (+ developer, admin-sistem)
--   3) Cabut grant Review Paket dari tim-pengadaan dan approver
--   4) Pindah user hari: tim-pengadaan → approver-pengadaan
--   5) kadivpeng: tambah approver-pengadaan, cabut approver
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten. Eksekusi setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/412_approver-pengadaan_review_paket_rbac.sql
-- Setelah sukses: login ulang agar menu/izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text := 'approver-pengadaan';
    v_mid_inbox text := 'procurement-request-approval';
    v_mid_view text := 'procurement-paket-view';
    v_uid_hari text;
    v_uid_kadiv text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format('SET search_path TO %I', v_schema);

    -- ── 1) Grup baru ──
    INSERT INTO fw_groups (group_id, name, description, level, active, created_at, updated_at)
    VALUES (
        v_gid,
        'Approver Pengadaan',
        'Kepala Divisi Pengadaan — review/publish paket (Review Paket)',
        0, 1, NOW(), NOW()
    )
    ON CONFLICT (group_id) DO UPDATE
    SET name = EXCLUDED.name,
        description = EXCLUDED.description,
        active = 1,
        updated_at = NOW();

    -- ── 2) Grant ke approver-pengadaan (+ pastikan developer / admin-sistem) ──
    INSERT INTO fw_group_has_modules (group_id, module_id, created_at, updated_at)
    SELECT g.group_id, m.module_id, NOW(), NOW()
    FROM (VALUES (v_gid), ('developer'), ('admin-sistem')) AS g(group_id)
    CROSS JOIN (VALUES (v_mid_inbox), (v_mid_view)) AS m(module_id)
    WHERE EXISTS (SELECT 1 FROM fw_groups fg WHERE fg.group_id = g.group_id)
      AND EXISTS (SELECT 1 FROM fw_modules fm WHERE fm.module_id = m.module_id)
    ON CONFLICT DO NOTHING;

    INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
    SELECT g.group_id, a.module_id, a.action_id, NOW(), NOW()
    FROM (VALUES (v_gid), ('developer'), ('admin-sistem')) AS g(group_id)
    CROSS JOIN fw_actions a
    WHERE EXISTS (SELECT 1 FROM fw_groups fg WHERE fg.group_id = g.group_id)
      AND (
          a.module_id = v_mid_inbox
          OR (a.module_id = v_mid_view AND a.action_id IN ('approval_get', 'approval_decide', 'data_list', 'proc_req_get'))
      )
    ON CONFLICT DO NOTHING;

    -- ── 3) Revoke Review Paket dari tim-pengadaan & approver ──
    DELETE FROM fw_group_has_actions
    WHERE group_id IN ('tim-pengadaan', 'approver')
      AND module_id = v_mid_inbox;

    DELETE FROM fw_group_has_modules
    WHERE group_id IN ('tim-pengadaan', 'approver')
      AND module_id = v_mid_inbox;

    DELETE FROM fw_group_has_actions
    WHERE group_id IN ('tim-pengadaan', 'approver')
      AND module_id = v_mid_view
      AND action_id IN ('approval_get', 'approval_decide');

    -- ── 4) User hari → approver-pengadaan (lepas tim-pengadaan) ──
    SELECT user_id INTO v_uid_hari
    FROM fw_users
    WHERE username = 'hari'
    LIMIT 1;

    IF v_uid_hari IS NOT NULL THEN
        INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
        VALUES (v_gid, v_uid_hari, NOW(), NOW())
        ON CONFLICT DO NOTHING;

        DELETE FROM fw_group_has_users
        WHERE group_id = 'tim-pengadaan'
          AND user_id = v_uid_hari;

        RAISE NOTICE '412: user hari dipindah ke %.', v_gid;
    ELSE
        RAISE NOTICE '412: user hari tidak ditemukan — lewati pindah membership.';
    END IF;

    -- ── 5) kadivpeng: +approver-pengadaan, −approver ──
    SELECT user_id INTO v_uid_kadiv
    FROM fw_users
    WHERE username = 'kadivpeng'
    LIMIT 1;

    IF v_uid_kadiv IS NOT NULL THEN
        INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
        VALUES (v_gid, v_uid_kadiv, NOW(), NOW())
        ON CONFLICT DO NOTHING;

        DELETE FROM fw_group_has_users
        WHERE group_id = 'approver'
          AND user_id = v_uid_kadiv;

        RAISE NOTICE '412: kadivpeng ditambah ke %; cabut approver.', v_gid;
    ELSE
        RAISE NOTICE '412: kadivpeng tidak ditemukan — lewati.';
    END IF;

    RAISE NOTICE '412: approver-pengadaan + RBAC Review Paket selesai (schema %).', v_schema;
END $$;
