-- =============================================================================
-- 409 — Aktifkan menu Review Paket + seed workflow PROCUREMENT_REQUEST_APPROVAL
--
-- Perubahan:
--   1) fw_modules.procurement-request-approval → nama "Review Paket", onmenu=1
--   2) Workflow: START → REVIEW_HEAD (Kepala Divisi Pengadaan 1.04.04) → END
--      (hanya review/publish; koreksi kembali lewat keputusan RETURN)
--
-- Schema: DB_PG_SCHEMA (eproc). Prasyarat: 371, 139/204, struktur Grahatama (354),
--         user kadivpeng (383) disarankan.
-- Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/409_review_paket_menu_and_workflow.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_tenant uuid;
    v_actor text;
    v_def uuid;
    v_ver uuid;
    v_org_pengadaan uuid;
    v_jab_kadiv uuid;
    v_n_start uuid;
    v_n_head uuid;
    v_n_end uuid;
    v_ready int;
    v_menu text := '010;Pre Procurement;ti ti-inbox/';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    EXECUTE format('SET search_path TO %I', v_schema);

    -- ── Menu Review Paket ──
    UPDATE fw_modules
    SET name = 'Review Paket',
        description = 'Review paket pengadaan oleh Kepala Divisi Pengadaan (publish / koreksi kembali)',
        menu = v_menu,
        sort_order = COALESCE(NULLIF(sort_order, 0), 135),
        onmenu = 1,
        active = 1,
        icon = COALESCE(NULLIF(trim(icon), ''), 'ti ti-file-check'),
        updated_at = NOW()
    WHERE module_id = 'procurement-request-approval';

    -- Pastikan grup approver + developer punya akses modul
    INSERT INTO fw_group_has_modules (group_id, module_id, created_at, updated_at)
    SELECT g.group_id, 'procurement-request-approval', NOW(), NOW()
    FROM fw_groups g
    WHERE g.group_id IN ('developer', 'approver', 'tim-pengadaan', 'admin-sistem')
    ON CONFLICT DO NOTHING;

    INSERT INTO fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
    SELECT g.group_id, a.module_id, a.action_id, NOW(), NOW()
    FROM fw_groups g
    CROSS JOIN fw_actions a
    WHERE g.group_id IN ('developer', 'approver', 'tim-pengadaan', 'admin-sistem')
      AND a.module_id = 'procurement-request-approval'
    ON CONFLICT DO NOTHING;

    IF to_regclass(format('%I.workflow_definitions', v_schema)) IS NULL THEN
        RAISE NOTICE '409: tabel workflow belum ada — menu diaktifkan; seed alur dilewati.';
        RETURN;
    END IF;

    SELECT user_id INTO v_actor
    FROM fw_users
    ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
    LIMIT 1;
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'Tidak ada pengguna.';
    END IF;

    SELECT tenant_id INTO v_tenant FROM instansi WHERE instansi_kode = '1' LIMIT 1;
    IF v_tenant IS NULL THEN
        SELECT tenant_id INTO v_tenant FROM organisasi LIMIT 1;
    END IF;
    IF v_tenant IS NULL THEN
        RAISE EXCEPTION 'Struktur organisasi belum ada.';
    END IF;

    SELECT organisasi_id INTO v_org_pengadaan
    FROM organisasi
    WHERE tenant_id = v_tenant AND organisasi_kode = '1.04.04'
    LIMIT 1;

    SELECT jabatan_id INTO v_jab_kadiv
    FROM jabatan
    WHERE tenant_id = v_tenant
      AND (jabatan_kode = '1.04.04' OR jabatan_nama ILIKE 'Kepala Divisi Pengadaan%')
    ORDER BY CASE WHEN jabatan_kode = '1.04.04' THEN 0 ELSE 1 END
    LIMIT 1;

    IF v_org_pengadaan IS NULL AND v_jab_kadiv IS NULL THEN
        RAISE EXCEPTION 'Unit/jabatan Kepala Divisi Pengadaan (1.04.04) tidak ditemukan.';
    END IF;

    INSERT INTO workflow_definitions (
        id, tenant_id, workflow_key, name, module_key, is_enabled, created_by, updated_by
    ) VALUES (
        gen_random_uuid(), v_tenant, 'PROCUREMENT_REQUEST_APPROVAL',
        'Review Paket Pengadaan', 'PROCUREMENT', 1, v_actor, v_actor
    )
    ON CONFLICT (tenant_id, workflow_key) DO UPDATE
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
      AND n.node_key = 'REVIEW_HEAD';
    IF v_ready >= 1 THEN
        RAISE NOTICE '409: PROCUREMENT_REQUEST_APPROVAL (REVIEW_HEAD) sudah ada — lewati seed alur.';
        RETURN;
    END IF;

    UPDATE workflow_versions
    SET status = 'retired', updated_by = v_actor, updated_at = now()
    WHERE definition_id = v_def AND status = 'published';

    INSERT INTO workflow_versions (
        id, definition_id, tenant_id, version_no, status, published_at, checksum, created_by, updated_by
    ) VALUES (
        gen_random_uuid(), v_def, v_tenant,
        COALESCE((SELECT max(version_no) FROM workflow_versions WHERE definition_id = v_def), 0) + 1,
        'published', now(), 'seed-review-paket-v1', v_actor, v_actor
    )
    RETURNING id INTO v_ver;

    INSERT INTO workflow_context_schemas (id, definition_id, tenant_id, schema_json, schema_version)
    VALUES (
        gen_random_uuid(), v_def, v_tenant,
        '{
            "required": ["origin_unit_id", "requester_id"],
            "fields": {
                "origin_unit_id": {"type": "uuid", "refresh": "SNAPSHOT_AT_START"},
                "requester_id": {"type": "string", "refresh": "SNAPSHOT_AT_START"},
                "amount": {"type": "number", "refresh": "REQUIRES_RESTART"}
            }
        }'::jsonb,
        1
    )
    ON CONFLICT (definition_id) DO UPDATE
    SET schema_json = EXCLUDED.schema_json, schema_version = EXCLUDED.schema_version;

    INSERT INTO workflow_nodes (id, version_id, tenant_id, node_key, node_type, label, sort_order, is_mandatory, config_json)
    VALUES
        (gen_random_uuid(), v_ver, v_tenant, 'START', 'START', 'Mulai', 1, 1, '{}'::jsonb),
        (gen_random_uuid(), v_ver, v_tenant, 'REVIEW_HEAD', 'APPROVAL', 'Review Kepala Divisi Pengadaan', 2, 1, '{}'::jsonb),
        (gen_random_uuid(), v_ver, v_tenant, 'END', 'END', 'Publish', 3, 1, '{}'::jsonb);

    SELECT id INTO v_n_start FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'START';
    SELECT id INTO v_n_head FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'REVIEW_HEAD';
    SELECT id INTO v_n_end FROM workflow_nodes WHERE version_id = v_ver AND node_key = 'END';

    -- Penerima: Kepala Divisi Pengadaan (jabatan bila ada; else kepala unit 1.04.04)
    IF v_jab_kadiv IS NOT NULL THEN
        INSERT INTO workflow_assignment_policies (id, node_id, tenant_id, resolver_type, target_config_json, fallback_policy)
        VALUES (
            gen_random_uuid(), v_n_head, v_tenant, 'POSITION',
            jsonb_build_object('jabatan_id', v_jab_kadiv, 'jabatan_kode', '1.04.04'),
            'BLOCK'
        );
    ELSE
        INSERT INTO workflow_assignment_policies (id, node_id, tenant_id, resolver_type, target_config_json, fallback_policy)
        VALUES (
            gen_random_uuid(), v_n_head, v_tenant, 'ORG_UNIT_ROLE',
            jsonb_build_object(
                'organisasi_id', v_org_pengadaan,
                'org_unit_code', '1.04.04',
                'role_key', 'PROCUREMENT_HEAD'
            ),
            'BLOCK'
        );
    END IF;

    INSERT INTO workflow_routing_policies (id, node_id, tenant_id, mode, allow_override, reason_required, candidate_scope_json)
    VALUES
        (gen_random_uuid(), v_n_start, v_tenant, 'AUTO', 0, 0, '{}'::jsonb),
        (gen_random_uuid(), v_n_head, v_tenant, 'AUTO', 0, 0, '{}'::jsonb);

    INSERT INTO workflow_edges (id, version_id, tenant_id, from_node_id, to_node_id, decision_code, priority, condition_json)
    VALUES
        (gen_random_uuid(), v_ver, v_tenant, v_n_start, v_n_head, NULL, 10, NULL),
        (gen_random_uuid(), v_ver, v_tenant, v_n_head, v_n_end, 'APPROVE', 10, NULL);

    RAISE NOTICE '409: Review Paket onmenu=1; PROCUREMENT_REQUEST_APPROVAL START→Kepala Divisi Pengadaan→END.';
END $$;
