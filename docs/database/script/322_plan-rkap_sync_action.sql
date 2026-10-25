-- =============================================================================
-- 322 — Action sinkron modul plan-rkap
--
-- Target PostgreSQL:
--   host     : 127.0.0.1
--   database : integra_app
--   schema   : DB_PG_SCHEMA=eproc (apps/api/.env)
--
-- Menambah rkap_sync (log=1) dan memberinya ke grup yang sudah melihat daftar.
-- Angka pagu tidak diubah; handler hanya memperbarui waktu sinkron.
--
-- Prasyarat: 321 (modul plan-rkap).
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/322_plan-rkap_sync_action.sql
-- Setelah sukses: login ulang agar tombol Sinkronkan muncul.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL
       OR to_regclass(format('%I.fw_actions', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel framework pada schema % belum tersedia.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (
            module_id, action_id, "option", action, description, log, created_at, updated_at
        )
        SELECT 'plan-rkap', 'rkap_sync', 'rkap', 'sync',
               'Sinkronkan pos anggaran dari sistem penganggaran', 1, NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = 'plan-rkap')
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema, v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'unit-pemohon',
        'approver',
        'tim-pengadaan',
        'keu',
        'executive',
        'admin-sistem'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (
                group_id, module_id, action_id, created_at, updated_at
            )
            SELECT %L, 'plan-rkap', 'rkap_sync', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
              AND EXISTS (
                  SELECT 1 FROM %I.fw_actions
                  WHERE module_id = 'plan-rkap' AND action_id = 'rkap_sync'
              )
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid, v_schema
        );
    END LOOP;

    RAISE NOTICE '322: action rkap_sync terdaftar di schema %.', v_schema;
END $$;
