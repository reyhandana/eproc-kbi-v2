-- =============================================================================
-- 011 — Action backup/impor untuk modul dev-db-explorer
-- Penyebab tombol unggah SQL disabled: can('import_run') false karena action
--   backup_* / download_file / import_run belum terdaftar di fw_actions modul ini
--   (sebelumnya hanya di modul lama dev-backup-db).
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE
-- Setelah eksekusi: login ulang (atau refresh boot) agar permission terbarui
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    -- ── fw_actions — backup / unduh / impor ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (
            module_id, action_id, "option", action, description, log, created_at, updated_at
        )
        VALUES
            (
                'dev-db-explorer',
                'backup_list',
                'backup',
                'list',
                'Daftar file backup',
                0,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'backup_run',
                'backup',
                'run',
                'Jalankan backup database',
                1,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'backup_delete',
                'backup',
                'delete',
                'Hapus file backup',
                1,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'download_file',
                'download',
                'file',
                'Unduh file backup',
                1,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'import_run',
                'import',
                'run',
                'Impor file SQL ke database',
                1,
                NOW(),
                NOW()
            )
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── fw_group_has_modules (developer) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'developer', 'dev-db-explorer', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema
    );

    -- ── fw_group_has_actions (developer — semua action modul) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'dev-db-explorer'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema,
        v_schema
    );

    -- ── Grup lain yang sudah punya data_list → dapat action backup/impor ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT DISTINCT gha.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_group_has_actions gha
        CROSS JOIN %I.fw_actions a
        WHERE gha.module_id = 'dev-db-explorer'
          AND gha.action_id = 'data_list'
          AND a.module_id = 'dev-db-explorer'
          AND a.action_id IN (
              'backup_list',
              'backup_run',
              'backup_delete',
              'download_file',
              'import_run'
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema,
        v_schema
    );

    RAISE NOTICE 'Action backup/impor dev-db-explorer terdaftar di schema %.', v_schema;
END $$;
