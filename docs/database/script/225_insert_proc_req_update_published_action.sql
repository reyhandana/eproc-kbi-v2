-- =============================================================================
-- 225 — Action proc_req_update_published (ubah paket yang sudah diumumkan)
--
-- Modul : procurement-paket-edit
-- Grup  : developer + admin-sistem (superadmin)
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- User biasa (tim-pengadaan) tetap memakai proc_req_update untuk
-- draft / dikembalikan / disetujui. Status published+ menolak tanpa action ini.
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/225_insert_proc_req_update_published_action.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'procurement-paket-edit';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (
                'procurement-paket-edit',
                'proc_req_update_published',
                'proc_req',
                'update_published',
                'Ubah paket yang sudah diumumkan (superadmin)',
                1,
                NOW(),
                NOW()
            )
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    -- Pastikan modul tetap terhubung ke grup superadmin
    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-sistem']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, %3$L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = %3$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);

        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, %3$L, 'proc_req_update_published', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
              AND EXISTS (
                  SELECT 1 FROM %1$I.fw_actions
                  WHERE module_id = %3$L AND action_id = 'proc_req_update_published'
              )
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;
END $$;
