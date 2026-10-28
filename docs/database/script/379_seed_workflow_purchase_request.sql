-- =============================================================================
-- 379 — Seed workflow PURCHASE_REQUEST_APPROVAL (contoh dokumen §13.1)
-- dipetakan ke struktur organisasi PT Grahatama (skrip 354):
--   Unit (sort 4) → Divisi (sort 3) → Direktorat (sort 2)
--   Verifikasi anggaran: unit 1.04.02.03
--   Review ad-hoc: unit Hukum 1.00.01.02 + unit Anggaran 1.04.02.03
--
-- Schema: DB_PG_SCHEMA (eproc). Prasyarat: 371, struktur organisasi (354).
-- Idempoten: jika versi terbit sudah berisi DIRECTOR_GATE + UNIT_HEAD, lewati.
--   ./script/run-pg-sql.sh docs/database/script/379_seed_workflow_purchase_request.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_instansi uuid;
    v_actor text;
    v_def uuid;
    v_ver uuid;
    v_lv_unit uuid;
    v_lv_div uuid;
    v_lv_dir uuid;
    v_org_budget uuid;
    v_org_legal uuid;
    v_n_start uuid;
    v_n_unit uuid;
    v_n_div uuid;
    v_n_budget uuid;
    v_n_gate uuid;
    v_n_dir uuid;
    v_n_end uuid;
    v_rp_div uuid;
    v_ready int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.workflow_definitions', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Jalankan 371 dulu.';
    END IF;
    EXECUTE format('SET search_path TO %I', v_schema);

    SELECT user_id INTO v_actor
    FROM fw_users
    ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
    LIMIT 1;
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Tidak ada pengguna.';
    END IF;

    SELECT tenant_id INTO v_instansi FROM instansi WHERE instansi_kode = '1' LIMIT 1;
    IF v_instansi IS NULL THEN
        SELECT tenant_id INTO v_instansi FROM organisasi LIMIT 1;
    END IF;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Struktur organisasi belum ada. Jalankan seed Grahatama (354) dulu.';
    END IF;

    SELECT ol.organisasi_level_id INTO v_lv_unit
    FROM organisasi_level ol
    JOIN instansi_level il ON il.instansi_level_id = ol.instansi_level_id
    WHERE ol.tenant_id = v_instansi AND ol.organisasi_level_nama = 'Unit'
    ORDER BY ol.organisasi_level_sort DESC LIMIT 1;
    SELECT ol.organisasi_level_id INTO v_lv_div
    FROM organisasi_level ol
    WHERE ol.tenant_id = v_instansi AND ol.organisasi_level_nama = 'Divisi'
    ORDER BY ol.organisasi_level_sort DESC LIMIT 1;
    SELECT ol.organisasi_level_id INTO v_lv_dir
    FROM organisasi_level ol
    WHERE ol.tenant_id = v_instansi AND ol.organisasi_level_nama = 'Direktorat'
    ORDER BY ol.organisasi_level_sort DESC LIMIT 1;
    IF v_lv_unit IS NULL OR v_lv_div IS NULL OR v_lv_dir IS NULL THEN
        RAISE EXCEPTION 'Level Unit/Divisi/Direktorat tidak ditemukan pada organisasi.';
    END IF;

    SELECT organisasi_id INTO v_org_budget
    FROM organisasi WHERE instansi_id = v_instansi AND organisasi_kode = '1.04.02.03' LIMIT 1;
    SELECT organisasi_id INTO v_org_legal
    FROM organisasi WHERE instansi_id = v_instansi AND organisasi_kode = '1.00.01.02' LIMIT 1;
    IF v_org_budget IS NULL OR v_org_legal IS NULL THEN
        RAISE EXCEPTION 'Unit Anggaran (1.04.02.03) atau Hukum (1.00.01.02) tidak ditemukan.';
    END IF;

    INSERT INTO workflow_definitions (
        id, tenant_id, workflow_key, name, module_key, is_enabled, created_by, updated_by
    ) VALUES (
        gen_random_uuid(), v_instansi, 'PURCHASE_REQUEST_APPROVAL',
        'Persetujuan Purchase Request', 'PROCUREMENT', 1, v_actor, v_actor
    )
    ON CONFLICT (tenant_id, workflow_key) DO UPDATE
    SET name = EXCLUDED.name, module_key = EXCLUDED.module_key, is_enabled = 1, updated_by = EXCLUDED.updated_by, updated_at = now()
    RETURNING id INTO v_def;

    SELECT count(*) INTO v_ready
    FROM workflow_nodes n
    JOIN workflow_versions v ON v.id = n.version_id
    WHERE v.definition_id = v_def AND v.status = 'published'
      AND n.node_key IN ('UNIT_HEAD', 'DIVISION_HEAD', 'DIRECTOR_GATE', 'BUDGET_REVIEW', 'DIRECTOR_APPROVAL');
    IF v_ready >= 5 THEN
        RAISE NOTICE '379: PURCHASE_REQUEST_APPROVAL sudah ada — lewati.';
        RETURN;
    END IF;

    UPDATE workflow_versions
    SET status = 'retired', updated_by = v_actor, updated_at = now()
    WHERE definition_id = v_def AND status = 'published';

    INSERT INTO workflow_versions (
        id, definition_id, tenant_id, version_no, status, published_at, checksum, created_by, updated_by
    ) VALUES (
        gen_random_uuid(), v_def, v_instansi,
        COALESCE((SELECT max(version_no) FROM workflow_versions WHERE definition_id = v_def), 0) + 1,
        'published', now(), 'seed-pr-grahatama-v1', v_actor, v_actor
    )
    RETURNING id INTO v_ver;

    INSERT INTO workflow_context_schemas (id, definition_id, tenant_id, schema_json, schema_version)
    VALUES (
        gen_random_uuid(), v_def, v_instansi,
        '{
            "required": ["origin_unit_id", "requester_id", "amount", "currency"],
            "fields": {
                "origin_unit_id": {"type": "uuid", "refresh": "SNAPSHOT_AT_START"},
                "requester_id": {"type": "string", "refresh": "SNAPSHOT_AT_START"},
                "amount": {"type": "number", "refresh": "REQUIRES_RESTART"},
                "currency": {"type": "string", "refresh": "SNAPSHOT_AT_START"}
            }
        }'::jsonb,
        1
    )
    ON CONFLICT (definition_id) DO UPDATE
    SET schema_json = EXCLUDED.schema_json, schema_version = EXCLUDED.schema_version;

    -- Langkah
    INSERT INTO workflow_nodes (id, version_id, tenant_id, node_key, node_type, label, sort_order, is_mandatory, config_json)
    VALUES
        (gen_random_uuid(), v_ver, v_instansi, 'START', 'START', 'Mulai', 1, 1, '{}'::jsonb),
        (gen_random_uuid(), v_ver, v_instansi, 'UNIT_HEAD', 'APPROVAL', 'Persetujuan Kepala Unit', 2, 1, '{}'::jsonb),
        (gen_random_uuid(), v_ver, v_instansi, 'DIVISION_HEAD', 'APPROVAL', 'Persetujuan Kepala Divisi', 3, 1, '{}'::jsonb),
        (gen_random_uuid(), v_ver, v_instansi, 'BUDGET_REVIEW', 'VERIFICATION', 'Verifikasi Unit Anggaran', 4, 0, '{}'::jsonb),
        (gen_random_uuid(), v_ver, v_instansi, 'DIRECTOR_GATE', 'CONDITION', 'Ambang persetujuan Direktur', 5, 1,
            '{"rule":{"field":"amount","operator":"gte","value":500000000}}'::jsonb),
        (gen_random_uuid(), v_ver, v_instansi, 'DIRECTOR_APPROVAL', 'APPROVAL', 'Persetujuan Direktur', 6, 1,
            '{"mandatory_when":{"field":"amount","operator":"gte","value":500000000}}'::jsonb),
        (gen_random_uuid(), v_ver, v_instansi, 'END', 'END', 'Selesai', 7, 1, '{}'::jsonb);

    SELECT id INTO v_n_start FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'START';
    SELECT id INTO v_n_unit FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'UNIT_HEAD';
    SELECT id INTO v_n_div FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'DIVISION_HEAD';
    SELECT id INTO v_n_budget FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'BUDGET_REVIEW';
    SELECT id INTO v_n_gate FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'DIRECTOR_GATE';
    SELECT id INTO v_n_dir FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'DIRECTOR_APPROVAL';
    SELECT id INTO v_n_end FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'END';

    -- Penerima
    INSERT INTO workflow_assignment_policies (id, node_id, tenant_id, resolver_type, target_config_json, fallback_policy)
    VALUES
        (gen_random_uuid(), v_n_unit, v_instansi, 'ORIGIN_ORG_HEAD', '{}'::jsonb, 'BLOCK'),
        (gen_random_uuid(), v_n_div, v_instansi, 'ANCESTOR_ORG_HEAD',
            jsonb_build_object('organisasi_level_id', v_lv_div, 'org_level_code', 'DIVISION'), 'BLOCK'),
        (gen_random_uuid(), v_n_budget, v_instansi, 'ORG_UNIT_ROLE',
            jsonb_build_object('organisasi_id', v_org_budget, 'org_unit_code', '1.04.02.03', 'role_key', 'BUDGET_VERIFIER'), 'BLOCK'),
        (gen_random_uuid(), v_n_dir, v_instansi, 'ANCESTOR_ORG_HEAD',
            jsonb_build_object('organisasi_level_id', v_lv_dir, 'org_level_code', 'DIRECTORATE'), 'BLOCK');

    -- Routing
    INSERT INTO workflow_routing_policies (id, node_id, tenant_id, mode, allow_override, reason_required, candidate_scope_json)
    VALUES
        (gen_random_uuid(), v_n_start, v_instansi, 'AUTO', 0, 0, '{}'::jsonb),
        (gen_random_uuid(), v_n_unit, v_instansi, 'AUTO', 0, 0, '{}'::jsonb),
        (gen_random_uuid(), v_n_div, v_instansi, 'HYBRID', 1, 1,
            jsonb_build_object('type', 'ALLOWED_ORG_UNITS', 'org_unit_codes', ARRAY['1.04.02.03', '1.00.01.02'])),
        (gen_random_uuid(), v_n_budget, v_instansi, 'AUTO', 0, 0, '{}'::jsonb),
        (gen_random_uuid(), v_n_dir, v_instansi, 'AUTO', 0, 0, '{}'::jsonb);

    SELECT id INTO v_rp_div FROM workflow_routing_policies WHERE node_id = v_n_div;

    INSERT INTO workflow_routing_options (id, routing_policy_id, tenant_id, to_node_id, option_key, label, sort_order)
    VALUES
        (gen_random_uuid(), v_rp_div, v_instansi, v_n_gate, 'to_director', 'Lanjut ke gerbang Direktur', 1),
        (gen_random_uuid(), v_rp_div, v_instansi, v_n_budget, 'to_budget', 'Verifikasi Unit Anggaran dulu', 2);

    -- Ad-hoc Kepala Divisi (dokumen §5)
    INSERT INTO workflow_adhoc_policies (
        id, node_id, tenant_id, allowed_actions_json, candidate_scope_json, max_nodes, max_depth, resume_policy
    ) VALUES (
        gen_random_uuid(), v_n_div, v_instansi,
        '["REQUEST_REVIEW","RETURN_FOR_REVISION"]'::jsonb,
        jsonb_build_object(
            'type', 'ALLOWED_ORG_UNITS',
            'org_unit_ids', ARRAY[v_org_legal, v_org_budget],
            'org_unit_codes', ARRAY['1.00.01.02', '1.04.02.03']
        ),
        3, 2, 'RETURN_TO_REQUESTING_TASK'
    );

    -- Jalur
    INSERT INTO workflow_edges (id, version_id, tenant_id, from_node_id, to_node_id, decision_code, priority, condition_json)
    VALUES
        (gen_random_uuid(), v_ver, v_instansi, v_n_start, v_n_unit, NULL, 10, NULL),
        (gen_random_uuid(), v_ver, v_instansi, v_n_unit, v_n_div, 'APPROVE', 10, NULL),
        (gen_random_uuid(), v_ver, v_instansi, v_n_div, v_n_gate, 'APPROVE', 10, NULL),
        (gen_random_uuid(), v_ver, v_instansi, v_n_div, v_n_budget, 'REDIRECT', 20, NULL),
        (gen_random_uuid(), v_ver, v_instansi, v_n_budget, v_n_gate, 'VERIFY', 10, NULL),
        (gen_random_uuid(), v_ver, v_instansi, v_n_gate, v_n_dir, 'on_true', 10,
            '{"field":"amount","operator":"gte","value":500000000}'::jsonb),
        (gen_random_uuid(), v_ver, v_instansi, v_n_gate, v_n_end, 'on_false', 20, NULL),
        (gen_random_uuid(), v_ver, v_instansi, v_n_dir, v_n_end, 'APPROVE', 10, NULL);

    RAISE NOTICE '379: PURCHASE_REQUEST_APPROVAL terbit (Unit → Divisi → [Anggaran] → Direktur ≥ 500 jt).';
END $$;
