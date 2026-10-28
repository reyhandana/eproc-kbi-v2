-- =============================================================================
-- 448 — RBAC picklist_user_instansi untuk katalog-marketplace (+ view)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (proyek ini: eproc)
-- Browse / detail marketplace scoped by instansi_id (user_instansi), tanpa jabatan.
--
-- Modul: katalog-marketplace, katalog-marketplace-view
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/448_picklist_user_instansi_rbac_katalog_marketplace.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mod text;
    v_mods text[] := ARRAY[
        'katalog-marketplace',
        'katalog-marketplace-view'
    ];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    FOREACH v_mod IN ARRAY v_mods LOOP
        IF NOT EXISTS (SELECT 1 FROM fw_modules WHERE module_id = v_mod) THEN
            RAISE NOTICE '448: lewati modul % (belum terdaftar).', v_mod;
            CONTINUE;
        END IF;

        INSERT INTO fw_actions (module_id, action_id, option, action, description, log, created_at, updated_at)
        VALUES (
            v_mod,
            'picklist_user_instansi',
            'picklist',
            'user_instansi',
            'Picklist instansi actor (user_instansi) untuk scope marketplace',
            0,
            NOW(),
            NOW()
        )
        ON CONFLICT DO NOTHING;

        INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, v_mod, 'picklist_user_instansi', NOW(), NOW()
          FROM fw_groups g
         WHERE EXISTS (
                SELECT 1 FROM fw_actions a
                 WHERE a.module_id = v_mod AND a.action_id = 'picklist_user_instansi'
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
                   AND x.action_id = 'picklist_user_instansi'
            );
    END LOOP;

    RAISE NOTICE '448: picklist_user_instansi marketplace selesai (schema %).', v_schema;
END $$;
