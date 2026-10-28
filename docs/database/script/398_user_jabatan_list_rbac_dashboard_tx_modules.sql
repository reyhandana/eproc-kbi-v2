-- =============================================================================
-- 398 — RBAC user_jabatan_list untuk dashboard + modul transaksi (gelombang 2/4)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: fw_modules / fw_actions / fw_groups
--
-- Modul: dashboard, dashboard-permintaan, dashboard-procurement, dashboard-eksekutif,
--         dashboard-harga, evaluasi, tender, penetapan, prakondisi, inbox, laporan
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/398_user_jabatan_list_rbac_dashboard_tx_modules.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mod text;
    v_mods text[] := ARRAY[
        'dashboard',
        'dashboard-permintaan',
        'dashboard-procurement',
        'dashboard-eksekutif',
        'dashboard-harga',
        'evaluasi',
        'tender',
        'penetapan',
        'prakondisi',
        'inbox',
        'laporan'
    ];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    FOREACH v_mod IN ARRAY v_mods LOOP
        IF NOT EXISTS (SELECT 1 FROM fw_modules WHERE module_id = v_mod) THEN
            RAISE NOTICE '398: lewati modul % (belum terdaftar).', v_mod;
            CONTINUE;
        END IF;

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
    END LOOP;

    RAISE NOTICE '398: user_jabatan_list RBAC siap untuk modul target.';
END $$;
