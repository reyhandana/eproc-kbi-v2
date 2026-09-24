-- =============================================================================
-- 116 — Rename fw_modules / fw_actions: rencana→plan, usulan→request*
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Setelah eksekusi: restart API, login ulang.
-- Idempoten: hanya rename bila lama ada dan baru belum ada.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    r record;
    v_old text;
    v_new text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    FOR r IN
        SELECT *
        FROM (
            VALUES
                ('rencana', 'plan', 'Plan'),
                ('usulan', 'request', 'Request'),
                ('usulan-edit', 'request-edit', 'RequestEdit'),
                ('usulan-view', 'request-view', 'RequestView')
        ) AS t(old_id, new_id, new_module)
    LOOP
        EXECUTE format(
            $sql$
            UPDATE %I.fw_modules
            SET module_id = %L,
                module = %L,
                updated_at = NOW()
            WHERE module_id = %L
              AND NOT EXISTS (
                  SELECT 1 FROM %I.fw_modules m2 WHERE m2.module_id = %L
              )
            $sql$,
            v_schema, r.new_id, r.new_module, r.old_id, v_schema, r.new_id
        );
    END LOOP;

    -- action_id: rencana_* → plan_*
    FOR r IN
        EXECUTE format(
            $sql$
            SELECT action_id AS old_id
            FROM %I.fw_actions
            WHERE action_id LIKE 'rencana\_%%'
            $sql$,
            v_schema
        )
    LOOP
        v_old := r.old_id;
        v_new := regexp_replace(v_old, '^rencana_', 'plan_');
        EXECUTE format(
            $sql$
            UPDATE %I.fw_actions
            SET action_id = %L, updated_at = NOW()
            WHERE action_id = %L
              AND NOT EXISTS (SELECT 1 FROM %I.fw_actions WHERE action_id = %L)
            $sql$,
            v_schema, v_new, v_old, v_schema, v_new
        );
    END LOOP;

    -- action_id: usulan_* → request_*
    FOR r IN
        EXECUTE format(
            $sql$
            SELECT action_id AS old_id
            FROM %I.fw_actions
            WHERE action_id LIKE 'usulan\_%%'
            $sql$,
            v_schema
        )
    LOOP
        v_old := r.old_id;
        v_new := regexp_replace(v_old, '^usulan_', 'request_');
        EXECUTE format(
            $sql$
            UPDATE %I.fw_actions
            SET action_id = %L, updated_at = NOW()
            WHERE action_id = %L
              AND NOT EXISTS (SELECT 1 FROM %I.fw_actions WHERE action_id = %L)
            $sql$,
            v_schema, v_new, v_old, v_schema, v_new
        );
    END LOOP;

    -- paket_usulan_picklist → paket_request_picklist
    EXECUTE format(
        $sql$
        UPDATE %I.fw_actions
        SET action_id = 'paket_request_picklist', updated_at = NOW()
        WHERE action_id = 'paket_usulan_picklist'
          AND NOT EXISTS (
              SELECT 1 FROM %I.fw_actions WHERE action_id = 'paket_request_picklist'
          )
        $sql$,
        v_schema, v_schema
    );

    -- action baru: paket_plan_item_picklist
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (action_id, module_id, "option", action, description, log, created_at, updated_at)
        SELECT 'paket_plan_item_picklist', 'paket', 'paket', 'plan_item_picklist',
               'Picklist plan item untuk paket', 0, NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = 'paket')
          AND NOT EXISTS (
              SELECT 1 FROM %I.fw_actions WHERE action_id = 'paket_plan_item_picklist'
          )
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, action_id)
        SELECT g.group_id, 'paket_plan_item_picklist'
        FROM (VALUES ('developer'), ('tim-pengadaan')) AS g(group_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = g.group_id)
          AND EXISTS (SELECT 1 FROM %I.fw_actions WHERE action_id = 'paket_plan_item_picklist')
          AND NOT EXISTS (
              SELECT 1 FROM %I.fw_group_has_actions
              WHERE group_id = g.group_id AND action_id = 'paket_plan_item_picklist'
          )
        $sql$,
        v_schema, v_schema, v_schema, v_schema
    );

    -- Menu Pre Procurement → plan + request
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET
            menu = '011;Pre Procurement;ti ti-clipboard/',
            updated_at = NOW()
        WHERE module_id IN ('plan', 'request')
        $sql$,
        v_schema
    );

    -- Approval matrix / instance: tipe dokumen usulan → request
    IF to_regclass(format('%I.approval_matrix', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$
            UPDATE %I.approval_matrix
            SET approval_matrix_tipe_dokumen = 'request', updated_at = NOW()
            WHERE approval_matrix_tipe_dokumen = 'usulan'
            $sql$,
            v_schema
        );
    END IF;
    IF to_regclass(format('%I.approval_instance', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$
            UPDATE %I.approval_instance
            SET approval_instance_tipe_dokumen = 'request'
            WHERE approval_instance_tipe_dokumen = 'usulan'
            $sql$,
            v_schema
        );
    END IF;

    -- Name/label umum (kolom fw_modules.name)
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET name = 'Plan (RUP)', updated_at = NOW()
        WHERE module_id = 'plan'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET name = 'Purchase Request', updated_at = NOW()
        WHERE module_id = 'request'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET name = 'Buat / Ubah Request', updated_at = NOW()
        WHERE module_id = 'request-edit'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET name = 'Detail Request', updated_at = NOW()
        WHERE module_id = 'request-view'
        $sql$,
        v_schema
    );

    RAISE NOTICE '116 OK: modules/actions renamed to plan/request*';
END;
$$;
