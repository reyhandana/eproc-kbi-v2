-- =============================================================================
-- 456 — request-approval: action user_jabatan_list + grant ke grup modul
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 134_insert_request-approval_module.sql
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/456_request-approval_user_jabatan_list_rbac.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mid text := 'request-approval';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF NOT EXISTS (SELECT 1 FROM fw_modules WHERE module_id = v_mid) THEN
        RAISE NOTICE '456: lewati — modul % belum terdaftar.', v_mid;
        RETURN;
    END IF;

    INSERT INTO fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
    VALUES (
        v_mid,
        'user_jabatan_list',
        'user',
        'jabatan_list',
        'Picklist jabatan aktif (scope instansi approval PR)',
        0,
        NOW(),
        NOW()
    )
    ON CONFLICT (module_id, action_id) DO UPDATE
    SET
        "option" = EXCLUDED."option",
        action = EXCLUDED.action,
        description = EXCLUDED.description,
        log = EXCLUDED.log,
        updated_at = NOW();

    INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
    SELECT g.group_id, v_mid, 'user_jabatan_list', NOW(), NOW()
    FROM fw_group_has_modules g
    WHERE g.module_id = v_mid
      AND EXISTS (SELECT 1 FROM fw_groups WHERE group_id = g.group_id)
    ON CONFLICT (group_id, module_id, action_id) DO NOTHING;

    RAISE NOTICE '456: user_jabatan_list siap untuk modul %.', v_mid;
END $$;
