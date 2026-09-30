-- =============================================================================
-- 132 — Registrasi modul plan-edit (form tambah/ubah paket RUP sebagai tab penuh)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: modul plan terdaftar (037/116)
-- Modul     : plan-edit (onmenu=0, onview=panel; dibuka dari modul plan)
-- Action    : data_list, plan_get, plan_insert, plan_update, plan_jenis_picklist,
--             plan_metode_picklist, plan_unit_picklist
-- Grup      : developer + unit-pemohon (semua action)
--
-- Idempoten: INSERT ... ON CONFLICT
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/132_insert_plan-edit_module.sql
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
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        VALUES
            ('plan-edit', 'PlanEdit', 'Tambah / Ubah Paket RUP',
             'Form tambah dan ubah paket RUP — dibuka sebagai tab dari daftar RUP.',
             '011;Pre Procurement;ti ti-clipboard/', 'ti ti-pencil', 1, 0, 'panel', 13,
             md5(random()::text || clock_timestamp()::text), NOW(), NOW())
        ON CONFLICT (module_id) DO NOTHING
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('plan-edit', 'data_list', 'data', 'list', 'Buka form paket', 0, NOW(), NOW()),
            ('plan-edit', 'plan_get', 'plan', 'get', 'Detail paket untuk form ubah', 0, NOW(), NOW()),
            ('plan-edit', 'plan_insert', 'plan', 'insert', 'Tambah paket RUP', 1, NOW(), NOW()),
            ('plan-edit', 'plan_update', 'plan', 'update', 'Ubah paket RUP', 1, NOW(), NOW()),
            ('plan-edit', 'plan_jenis_picklist', 'plan', 'jenis_picklist', 'Picklist jenis pengadaan', 0, NOW(), NOW()),
            ('plan-edit', 'plan_metode_picklist', 'plan', 'metode_picklist', 'Picklist metode pengadaan', 0, NOW(), NOW()),
            ('plan-edit', 'plan_unit_picklist', 'plan', 'unit_picklist', 'Picklist unit pengusul', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
        $sql$,
        v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY['developer', 'unit-pemohon']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'plan-edit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'plan-edit'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '132: modul plan-edit terdaftar di schema %.', v_schema;
END $$;
