-- =============================================================================
-- 397 — RBAC user_jabatan_list paket / dashboard / transaksi internal
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/397_user_jabatan_list_rbac_paket_dashboard_tx.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_mod text;
    v_mods text[] := ARRAY[
        'paket',
        'paket-agenda',
        'paket-kalender',
        'procurement-process',
        'procurement-paket-view',
        'procurement-request-approval',
        'tender',
        'evaluasi',
        'penetapan',
        'prakondisi',
        'inbox',
        'laporan',
        'dashboard-permintaan',
        'dashboard-procurement',
        'dashboard-eksekutif',
        'dashboard-harga',
        'plan-edit',
        'stage-aanwijzing-view',
        'stage-aanwijzing-edit',
        'stage-aanwijzing-process',
        'stage-aanwijzing-ba',
        'stage-pengumuman',
        'stage-pengumuman-edit',
        'stage-pengumuman-email'
    ];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    FOREACH v_mod IN ARRAY v_mods LOOP
        IF NOT EXISTS (SELECT 1 FROM fw_modules WHERE module_id = v_mod) THEN
            RAISE NOTICE '397: lewati modul % (belum terdaftar).', v_mod;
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

    RAISE NOTICE '397: user_jabatan_list RBAC siap.';
END $$;
