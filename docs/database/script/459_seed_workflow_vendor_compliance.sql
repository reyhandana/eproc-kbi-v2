-- =============================================================================
-- 459 — Alur VENDOR_COMPLIANCE_REVIEW: satu langkah pengadaan, bisa diubah di workflow-edit
-- Schema: DB_PG_SCHEMA (eproc). Idempoten per instansi.
-- Unit: kode 1.04.04.02, atau nama mengandung pengadaan, atau organisasi pertama.
--   ./script/run-pg-sql.sh docs/database/script/459_seed_workflow_vendor_compliance.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_instansi uuid;
    v_actor text;
    v_org uuid;
    v_def uuid;
    v_ver uuid;
    v_start uuid;
    v_review uuid;
    v_end uuid;
    v_ready int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.workflow_definitions', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel alur kerja belum ada.';
    END IF;
    EXECUTE format('SET search_path TO %I', v_schema);

    SELECT user_id INTO v_actor
    FROM fw_users
    ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
    LIMIT 1;
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Tidak ada pengguna.';
    END IF;

    FOR v_instansi IN SELECT instansi_id FROM instansi LOOP
        SELECT organisasi_id INTO v_org
        FROM organisasi
        WHERE instansi_id = v_instansi
        ORDER BY
            CASE WHEN organisasi_kode = '1.04.04.02' THEN 0
                 WHEN organisasi_nama ILIKE '%pengadaan%' THEN 1
                 ELSE 2 END,
            organisasi_kode
        LIMIT 1;
        IF v_org IS NULL THEN
            RAISE NOTICE '459: instansi % tanpa organisasi — dilewati.', v_instansi;
            CONTINUE;
        END IF;

        INSERT INTO workflow_definitions (
            id, instansi_id, workflow_key, name, module_key, is_enabled, created_by, updated_by
        ) VALUES (
            gen_random_uuid(), v_instansi, 'VENDOR_COMPLIANCE_REVIEW',
            'Tinjauan Kelengkapan Penyedia', 'VENDOR_MANAGEMENT', 1, v_actor, v_actor
        )
        ON CONFLICT (instansi_id, workflow_key) DO UPDATE
        SET name = EXCLUDED.name, module_key = EXCLUDED.module_key, is_enabled = 1, updated_at = now()
        RETURNING id INTO v_def;

        SELECT count(*) INTO v_ready
        FROM workflow_nodes n
        JOIN workflow_versions v ON v.id = n.version_id
        WHERE v.definition_id = v_def AND v.status = 'published' AND n.node_key = 'PROCUREMENT_REVIEW';
        IF v_ready >= 1 THEN
            CONTINUE;
        END IF;

        UPDATE workflow_versions
        SET status = 'retired', updated_by = v_actor, updated_at = now()
        WHERE definition_id = v_def AND status = 'published';

        INSERT INTO workflow_versions (
            id, definition_id, instansi_id, version_no, status, published_at, checksum, created_by, updated_by
        ) VALUES (
            gen_random_uuid(), v_def, v_instansi,
            COALESCE((SELECT max(version_no) FROM workflow_versions WHERE definition_id = v_def), 0) + 1,
            'published', now(), 'seed-vendor-compliance-v1', v_actor, v_actor
        )
        RETURNING id INTO v_ver;

        INSERT INTO workflow_nodes (id, version_id, instansi_id, node_key, node_type, label, sort_order, is_mandatory, config_json)
        VALUES
            (gen_random_uuid(), v_ver, v_instansi, 'START', 'START', 'Mulai', 1, 1, '{}'::jsonb),
            (gen_random_uuid(), v_ver, v_instansi, 'PROCUREMENT_REVIEW', 'VERIFICATION', 'Tinjauan kelengkapan', 2, 1,
             '{"module_id":"vendor-compliance-edit"}'::jsonb),
            (gen_random_uuid(), v_ver, v_instansi, 'END', 'END', 'Selesai', 3, 1, '{}'::jsonb);

        SELECT id INTO v_start FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'START';
        SELECT id INTO v_review FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'PROCUREMENT_REVIEW';
        SELECT id INTO v_end FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'END';

        INSERT INTO workflow_assignment_policies (id, node_id, instansi_id, resolver_type, target_config_json, fallback_policy)
        VALUES (
            gen_random_uuid(), v_review, v_instansi, 'ORG_UNIT_ROLE',
            jsonb_build_object('organisasi_id', v_org, 'role_key', 'VENDOR_COMPLIANCE_REVIEWER'),
            'BLOCK'
        );

        INSERT INTO workflow_routing_policies (id, node_id, instansi_id, mode, allow_override, reason_required, candidate_scope_json)
        VALUES
            (gen_random_uuid(), v_start, v_instansi, 'AUTO', 0, 0, '{}'::jsonb),
            (gen_random_uuid(), v_review, v_instansi, 'AUTO', 0, 0, '{}'::jsonb);

        INSERT INTO workflow_edges (id, version_id, instansi_id, from_node_id, to_node_id, decision_code, priority, condition_json)
        VALUES
            (gen_random_uuid(), v_ver, v_instansi, v_start, v_review, NULL, 10, NULL),
            (gen_random_uuid(), v_ver, v_instansi, v_review, v_end, 'VERIFY', 10, NULL);
    END LOOP;

    RAISE NOTICE '459: VENDOR_COMPLIANCE_REVIEW siap (satu langkah pengadaan).';
END $$;
