-- =============================================================================
-- 439 — Hapus semua data domain plan (plan, plan_item, plan_rkap) — tanpa seed
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Lepas FK request/paket → plan_item; bersihkan workflow + approval plan; audit terkait.
--
-- ⚠️ Mutasi destruktif. Konfirmasi user sebelum eksekusi (rule 23).
--   bash script/run-pg-sql.sh docs/database/script/439_purge_plan_domain_data.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n_item int := 0;
    v_n_plan int := 0;
    v_n_rkap int := 0;
    v_n_wf int := 0;
    v_n_appr int := 0;
    v_n_audit int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.plan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel plan belum ada.';
    END IF;

    -- ── Lepas rujukan domain ke plan_item ──
    IF to_regclass(format('%I.request', v_schema)) IS NOT NULL THEN
        UPDATE request SET plan_item_id = NULL WHERE plan_item_id IS NOT NULL;
    END IF;
    IF to_regclass(format('%I.paket', v_schema)) IS NOT NULL THEN
        UPDATE paket SET plan_item_id = NULL WHERE plan_item_id IS NOT NULL;
    END IF;
    IF to_regclass(format('%I.paket_item_source', v_schema)) IS NOT NULL THEN
        DELETE FROM paket_item_source WHERE plan_item_id IS NOT NULL;
    END IF;
    IF to_regclass(format('%I.proc_req_item_source', v_schema)) IS NOT NULL THEN
        DELETE FROM proc_req_item_source WHERE plan_item_id IS NOT NULL;
    END IF;

    -- ── Workflow plan / plan_item ──
    IF to_regclass(format('%I.workflow_instances', v_schema)) IS NOT NULL
       AND to_regclass(format('%I.plan_item', v_schema)) IS NOT NULL THEN
        CREATE TEMP TABLE _wf_plan (id uuid PRIMARY KEY) ON COMMIT DROP;
        INSERT INTO _wf_plan (id)
        SELECT i.id
          FROM workflow_instances i
         WHERE i.workflow_key::text IN ('PLAN_ITEM_APPROVAL', 'PLAN_APPROVAL')
            OR (
                to_regclass(format('%I.plan_item', v_schema)) IS NOT NULL
                AND i.entity_id IN (SELECT plan_item_id::text FROM plan_item)
            );

        IF EXISTS (SELECT 1 FROM _wf_plan) THEN
            IF to_regclass(format('%I.workflow_tasks', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_tasks t USING _wf_plan w WHERE t.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_decisions', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_decisions d USING _wf_plan w WHERE d.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_execution_tokens', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_execution_tokens x USING _wf_plan w WHERE x.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_instance_nodes', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_instance_nodes n USING _wf_plan w WHERE n.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_instance_edges', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_instance_edges e USING _wf_plan w WHERE e.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_route_decisions', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_route_decisions r USING _wf_plan w WHERE r.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_outbox_events', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_outbox_events o USING _wf_plan w WHERE o.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_inbox_receipts', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_inbox_receipts r USING _wf_plan w WHERE r.instance_id = w.id;
            END IF;
            IF to_regclass(format('%I.workflow_audit_logs', v_schema)) IS NOT NULL THEN
                DELETE FROM workflow_audit_logs a USING _wf_plan w WHERE a.instance_id = w.id;
            END IF;
            DELETE FROM workflow_instances i USING _wf_plan w WHERE i.id = w.id;
            GET DIAGNOSTICS v_n_wf = ROW_COUNT;
        END IF;
    END IF;

    -- ── Approval legacy (tipe dokumen plan) ──
    IF to_regclass(format('%I.approval_instance', v_schema)) IS NOT NULL THEN
        IF to_regclass(format('%I.approval_tautan_publik', v_schema)) IS NOT NULL THEN
            DELETE FROM approval_tautan_publik tp
             WHERE tp.approval_tugas_id IN (
                SELECT t.approval_tugas_id
                  FROM approval_tugas t
                  JOIN approval_instance i ON i.approval_instance_id = t.approval_instance_id
                 WHERE i.approval_instance_tipe_dokumen IN ('plan', 'plan_item', 'plan_rkap')
             );
        END IF;
        IF to_regclass(format('%I.approval_tugas', v_schema)) IS NOT NULL THEN
            DELETE FROM approval_tugas t
             USING approval_instance i
             WHERE t.approval_instance_id = i.approval_instance_id
               AND i.approval_instance_tipe_dokumen IN ('plan', 'plan_item', 'plan_rkap');
        END IF;
        DELETE FROM approval_instance
         WHERE approval_instance_tipe_dokumen IN ('plan', 'plan_item', 'plan_rkap');
        GET DIAGNOSTICS v_n_appr = ROW_COUNT;
    END IF;

    -- ── Audit terkait plan ──
    IF to_regclass(format('%I.audit_log', v_schema)) IS NOT NULL THEN
        DELETE FROM audit_log
         WHERE audit_log_tipe_entitas IN ('plan', 'plan_item', 'plan_rkap');
        GET DIAGNOSTICS v_n_audit = ROW_COUNT;
    END IF;

    IF to_regclass(format('%I.plan_item', v_schema)) IS NOT NULL THEN
        DELETE FROM plan_item;
        GET DIAGNOSTICS v_n_item = ROW_COUNT;
    END IF;

    IF to_regclass(format('%I.plan_rkap', v_schema)) IS NOT NULL THEN
        DELETE FROM plan_rkap;
        GET DIAGNOSTICS v_n_rkap = ROW_COUNT;
    END IF;

    DELETE FROM plan;
    GET DIAGNOSTICS v_n_plan = ROW_COUNT;

    RAISE NOTICE '439: hapus plan_item=%, plan=%, plan_rkap=%, workflow=%, approval=%, audit=%; schema %.',
        v_n_item, v_n_plan, v_n_rkap, v_n_wf, v_n_appr, v_n_audit, v_schema;
END $$;
