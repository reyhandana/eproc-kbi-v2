-- =============================================================================
-- 408 — RBAC user_jabatan_list untuk dashboard-kinerja-vendor
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Modul internal kinerja penyedia (bukan portal vendor).
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/408_user_jabatan_list_rbac_dashboard-kinerja-vendor.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mod text := 'dashboard-kinerja-vendor';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF NOT EXISTS (SELECT 1 FROM fw_modules WHERE module_id = v_mod) THEN
        RAISE NOTICE '408: lewati modul % (belum terdaftar).', v_mod;
    ELSE

    INSERT INTO fw_actions (module_id, action_id, option, action, description, log, created_at, updated_at)
    VALUES (
        v_mod,
        'user_jabatan_list',
        'user_jabatan',
        'list',
        'Daftar penempatan jabatan aktif untuk konteks modul',
        0,
        NOW(),
        NOW()
    )
    ON CONFLICT DO NOTHING;

    INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
    SELECT g.group_id, v_mod, 'user_jabatan_list', NOW(), NOW()
      FROM fw_groups g
     WHERE EXISTS (
            SELECT 1 FROM fw_actions a
             WHERE a.module_id = v_mod AND a.action_id = 'user_jabatan_list'
        )
       AND (
            g.group_id = 'developer'
            OR EXISTS (
                SELECT 1 FROM fw_group_has_modules ghm
                 WHERE ghm.group_id = g.group_id AND ghm.module_id = v_mod
            )
        )
       AND NOT EXISTS (
            SELECT 1 FROM fw_group_has_actions x
             WHERE x.group_id = g.group_id
               AND x.module_id = v_mod
               AND x.action_id = 'user_jabatan_list'
        );

    RAISE NOTICE '408: user_jabatan_list RBAC siap untuk dashboard-kinerja-vendor.';
    END IF;
END $$;
