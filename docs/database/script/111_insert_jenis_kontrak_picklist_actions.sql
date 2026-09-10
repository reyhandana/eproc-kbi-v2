-- =============================================================================
-- 111 — Action picklist jenis kontrak (usulan-edit + rencana)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 080/083 (usulan-edit), 086 (rencana), 109 (md_jenis_kontrak)
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING
-- Eksekusi manual user
--   ./script/run-pg-sql.sh docs/database/script/111_insert_jenis_kontrak_picklist_actions.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('usulan-edit', 'usulan_jenis_kontrak_picklist', 'usulan', 'jenis_kontrak_picklist',
             'Picklist jenis kontrak (md_jenis_kontrak)', 0, NOW(), NOW()),
            ('rencana', 'rencana_jenis_kontrak_picklist', 'rencana', 'jenis_kontrak_picklist',
             'Picklist jenis kontrak (md_jenis_kontrak)', 0, NOW(), NOW())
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

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.action_id IN ('usulan_jenis_kontrak_picklist', 'rencana_jenis_kontrak_picklist')
          AND a.module_id IN ('usulan-edit', 'rencana')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v.group_id, v.module_id, v.action_id, NOW(), NOW()
        FROM (
            VALUES
                ('unit-pemohon', 'usulan-edit', 'usulan_jenis_kontrak_picklist'),
                ('approver', 'usulan-edit', 'usulan_jenis_kontrak_picklist'),
                ('keu', 'usulan-edit', 'usulan_jenis_kontrak_picklist'),
                ('kepatuhan', 'usulan-edit', 'usulan_jenis_kontrak_picklist'),
                ('tim-pengadaan', 'usulan-edit', 'usulan_jenis_kontrak_picklist'),
                ('unit-pemohon', 'rencana', 'rencana_jenis_kontrak_picklist'),
                ('approver', 'rencana', 'rencana_jenis_kontrak_picklist')
        ) AS v(group_id, module_id, action_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups g WHERE g.group_id = v.group_id)
          AND EXISTS (
              SELECT 1 FROM %I.fw_actions a
              WHERE a.module_id = v.module_id AND a.action_id = v.action_id
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE '111: picklist jenis kontrak (usulan-edit, rencana) siap di schema %.', v_schema;
END $$;
