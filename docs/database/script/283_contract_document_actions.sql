-- =============================================================================
-- 283 — Action dokumen pada modul contract (meta tautan contract_document)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- Prasyarat: 280_insert_contract_module.sql (modul contract sudah terdaftar)
--            277_contract_execution_ddl.sql (tabel contract_document)
--
-- Action baru:
--   document_list, document_upsert
--
-- Assign (hanya bila grup ada):
--   developer, tim-pengadaan → kedua action
--   contract-owner, vendor   → kedua action (final hanya staf, di service)
--   executive, keu           → document_list
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/283_contract_document_actions.sql
-- Setelah sukses: login ulang agar izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_actions', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_actions tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('contract', 'document_list', 'document', 'list', 'Daftar dokumen pendukung kontrak', 0, NOW(), NOW()),
            ('contract', 'document_upsert', 'document', 'upsert', 'Catat atau ubah meta dokumen kontrak', 1, NOW(), NOW())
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

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'contract-owner', 'vendor']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract'
              AND a.action_id IN ('document_list', 'document_upsert')
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    FOREACH v_gid IN ARRAY ARRAY['executive', 'keu']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract'
              AND a.action_id = 'document_list'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '283: action dokumen modul contract dicatat di schema % (grup yang belum ada dilewati).', v_schema;
END $$;
