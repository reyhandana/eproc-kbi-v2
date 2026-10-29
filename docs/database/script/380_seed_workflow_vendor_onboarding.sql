-- =============================================================================
-- 380 — Seed workflow VENDOR_ONBOARDING_VERIFICATION (adaptasi dokumen §13.2)
-- dipetakan ke struktur organisasi PT Grahatama (skrip 354), sekuensial Fase 1
-- (tanpa PARALLEL_FORK/JOIN):
--   COMPLIANCE_CHECK  → unit 1.04.03.02 (Unit Kepatuhan dan Anti-Fraud)
--   PROCUREMENT_CHECK → unit 1.04.04.02 (Unit Manajemen Vendor dan Kontrak)
--   PROCUREMENT_HEAD  → ANCESTOR Divisi (kepala Divisi Pengadaan)
--   Ad-hoc review     → unit Hukum 1.00.01.02
--
-- Schema: DB_PG_SCHEMA (eproc). Prasyarat: 371, 444 (kolom workflow_* = instansi_id).
-- Scope seed: instansi_id baris instansi (bukan instansi.tenant_id konfigurasi MD).
-- Idempoten: jika versi terbit sudah berisi COMPLIANCE_CHECK + PROCUREMENT_CHECK
--            + PROCUREMENT_HEAD, lewati.
--   ./script/run-pg-sql.sh docs/database/script/380_seed_workflow_vendor_onboarding.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_instansi uuid;
    v_actor text;
    v_def uuid;
    v_ver uuid;
    v_lv_div uuid;
    v_org_compliance uuid;
    v_org_vendor uuid;
    v_org_legal uuid;
    v_n_start uuid;
    v_n_comp uuid;
    v_n_proc uuid;
    v_n_head uuid;
    v_n_end uuid;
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

    SELECT instansi_id INTO v_instansi FROM instansi WHERE instansi_kode = '1' LIMIT 1;
    IF v_instansi IS NULL THEN
        SELECT instansi_id INTO v_instansi FROM organisasi LIMIT 1;
    END IF;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Struktur organisasi belum ada. Jalankan seed Grahatama (354) dulu.';
    END IF;

    SELECT ol.organisasi_level_id INTO v_lv_div
    FROM organisasi_level ol
    WHERE ol.instansi_id = v_instansi AND ol.organisasi_level_nama = 'Divisi'
    ORDER BY ol.organisasi_level_sort DESC LIMIT 1;
    IF v_lv_div IS NULL THEN
        RAISE EXCEPTION 'Level Divisi tidak ditemukan pada organisasi.';
    END IF;

    SELECT organisasi_id INTO v_org_compliance
    FROM organisasi WHERE instansi_id = v_instansi AND organisasi_kode = '1.04.03.02' LIMIT 1;
    SELECT organisasi_id INTO v_org_vendor
    FROM organisasi WHERE instansi_id = v_instansi AND organisasi_kode = '1.04.04.02' LIMIT 1;
    SELECT organisasi_id INTO v_org_legal
    FROM organisasi WHERE instansi_id = v_instansi AND organisasi_kode = '1.00.01.02' LIMIT 1;
    IF v_org_compliance IS NULL OR v_org_vendor IS NULL OR v_org_legal IS NULL THEN
        RAISE EXCEPTION 'Unit Kepatuhan (1.04.03.02), Vendor (1.04.04.02), atau Hukum (1.00.01.02) tidak ditemukan.';
    END IF;

    INSERT INTO workflow_definitions (
        id, instansi_id, workflow_key, name, module_key, is_enabled, created_by, updated_by
    ) VALUES (
        gen_random_uuid(), v_instansi, 'VENDOR_ONBOARDING_VERIFICATION',
        'Onboarding Penyedia', 'VENDOR_MANAGEMENT', 1, v_actor, v_actor
    )
    ON CONFLICT (instansi_id, workflow_key) DO UPDATE
    SET name = EXCLUDED.name,
        module_key = EXCLUDED.module_key,
        is_enabled = 1,
        updated_by = EXCLUDED.updated_by,
        updated_at = now()
    RETURNING id INTO v_def;

    SELECT count(*) INTO v_ready
    FROM workflow_nodes n
    JOIN workflow_versions v ON v.id = n.version_id
    WHERE v.definition_id = v_def AND v.status = 'published'
      AND n.node_key IN ('COMPLIANCE_CHECK', 'PROCUREMENT_CHECK', 'PROCUREMENT_HEAD');
    IF v_ready >= 3 THEN
        RAISE NOTICE '380: VENDOR_ONBOARDING_VERIFICATION sudah lengkap — lewati.';
        RETURN;
    END IF;

    UPDATE workflow_versions
    SET status = 'retired', updated_by = v_actor, updated_at = now()
    WHERE definition_id = v_def AND status = 'published';

    INSERT INTO workflow_versions (
        id, definition_id, instansi_id, version_no, status, published_at, checksum, created_by, updated_by
    ) VALUES (
        gen_random_uuid(), v_def, v_instansi,
        COALESCE((SELECT max(version_no) FROM workflow_versions WHERE definition_id = v_def), 0) + 1,
        'published', now(), 'seed-vendor-grahatama-seq-v1', v_actor, v_actor
    )
    RETURNING id INTO v_ver;

    INSERT INTO workflow_context_schemas (id, definition_id, instansi_id, schema_json, schema_version)
    VALUES (
        gen_random_uuid(), v_def, v_instansi,
        '{
            "required": ["origin_unit_id", "requester_id", "vendor_id"],
            "fields": {
                "origin_unit_id": {"type": "uuid", "refresh": "SNAPSHOT_AT_START"},
                "requester_id": {"type": "string", "refresh": "SNAPSHOT_AT_START"},
                "vendor_id": {"type": "uuid", "refresh": "SNAPSHOT_AT_START"}
            }
        }'::jsonb,
        1
    )
    ON CONFLICT (definition_id) DO UPDATE
    SET schema_json = EXCLUDED.schema_json, schema_version = EXCLUDED.schema_version;

    INSERT INTO workflow_nodes (id, version_id, instansi_id, node_key, node_type, label, sort_order, is_mandatory, config_json)
    VALUES
        (gen_random_uuid(), v_ver, v_instansi, 'START', 'START', 'Mulai', 1, 1, '{}'::jsonb),
        (gen_random_uuid(), v_ver, v_instansi, 'COMPLIANCE_CHECK', 'VERIFICATION', 'Verifikasi kepatuhan', 2, 1, '{}'::jsonb),
        (gen_random_uuid(), v_ver, v_instansi, 'PROCUREMENT_CHECK', 'VERIFICATION', 'Verifikasi data pengadaan', 3, 1, '{}'::jsonb),
        (gen_random_uuid(), v_ver, v_instansi, 'PROCUREMENT_HEAD', 'APPROVAL', 'Persetujuan Kepala Divisi Pengadaan', 4, 1, '{}'::jsonb),
        (gen_random_uuid(), v_ver, v_instansi, 'END', 'END', 'Selesai', 5, 1, '{}'::jsonb);

    SELECT id INTO v_n_start FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'START';
    SELECT id INTO v_n_comp FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'COMPLIANCE_CHECK';
    SELECT id INTO v_n_proc FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'PROCUREMENT_CHECK';
    SELECT id INTO v_n_head FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'PROCUREMENT_HEAD';
    SELECT id INTO v_n_end FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'END';

    INSERT INTO workflow_assignment_policies (id, node_id, instansi_id, resolver_type, target_config_json, fallback_policy)
    VALUES
        (gen_random_uuid(), v_n_comp, v_instansi, 'ORG_UNIT_ROLE',
            jsonb_build_object(
                'organisasi_id', v_org_compliance,
                'org_unit_code', '1.04.03.02',
                'role_key', 'VENDOR_COMPLIANCE_VERIFIER'
            ), 'BLOCK'),
        (gen_random_uuid(), v_n_proc, v_instansi, 'ORG_UNIT_ROLE',
            jsonb_build_object(
                'organisasi_id', v_org_vendor,
                'org_unit_code', '1.04.04.02',
                'role_key', 'VENDOR_DATA_VERIFIER'
            ), 'BLOCK'),
        (gen_random_uuid(), v_n_head, v_instansi, 'ANCESTOR_ORG_HEAD',
            jsonb_build_object('organisasi_level_id', v_lv_div, 'org_level_code', 'DIVISION'), 'BLOCK');

    INSERT INTO workflow_routing_policies (id, node_id, instansi_id, mode, allow_override, reason_required, candidate_scope_json)
    VALUES
        (gen_random_uuid(), v_n_start, v_instansi, 'AUTO', 0, 0, '{}'::jsonb),
        (gen_random_uuid(), v_n_comp, v_instansi, 'AUTO', 0, 0, '{}'::jsonb),
        (gen_random_uuid(), v_n_proc, v_instansi, 'AUTO', 0, 0, '{}'::jsonb),
        (gen_random_uuid(), v_n_head, v_instansi, 'AUTO', 0, 0, '{}'::jsonb);

    INSERT INTO workflow_adhoc_policies (
        id, node_id, instansi_id, allowed_actions_json, candidate_scope_json, max_nodes, max_depth, resume_policy
    ) VALUES (
        gen_random_uuid(), v_n_head, v_instansi,
        '["REQUEST_REVIEW","RETURN_FOR_REVISION"]'::jsonb,
        jsonb_build_object(
            'type', 'ALLOWED_ORG_UNITS',
            'org_unit_ids', ARRAY[v_org_legal],
            'org_unit_codes', ARRAY['1.00.01.02']
        ),
        3, 2, 'RETURN_TO_REQUESTING_TASK'
    );

    INSERT INTO workflow_edges (id, version_id, instansi_id, from_node_id, to_node_id, decision_code, priority, condition_json)
    VALUES
        (gen_random_uuid(), v_ver, v_instansi, v_n_start, v_n_comp, NULL, 10, NULL),
        (gen_random_uuid(), v_ver, v_instansi, v_n_comp, v_n_proc, 'VERIFY', 10, NULL),
        (gen_random_uuid(), v_ver, v_instansi, v_n_proc, v_n_head, 'VERIFY', 10, NULL),
        (gen_random_uuid(), v_ver, v_instansi, v_n_head, v_n_end, 'APPROVE', 10, NULL);

    RAISE NOTICE '380: VENDOR_ONBOARDING_VERIFICATION terbit (Kepatuhan → Vendor → Kepala Divisi Pengadaan).';
END $$;
