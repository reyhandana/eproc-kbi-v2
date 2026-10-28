-- =============================================================================
-- 372 — Migrasi md_alur* → workflow_definitions / versions / nodes (published)
--
-- Schema: DB_PG_SCHEMA (default eproc). Prasyarat: 371.
-- Setiap alur aktif → 1 definition (workflow_key dari flag pertama) + version 1 published
-- + node START/APPROVAL…/END sequential dari md_alur_level (non-tembusan).
-- Eksekusi: ./script/run-pg-sql.sh docs/database/script/372_migrate_md_alur_to_workflow.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    r record;
    lvl record;
    v_def uuid;
    v_ver uuid;
    v_prev uuid;
    v_node uuid;
    v_start uuid;
    v_key text;
    v_sort int;
    v_resolver text;
    v_target jsonb;
BEGIN
    IF to_regclass(format('%I.workflow_definitions', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Jalankan 371 dulu.';
    END IF;
    IF to_regclass(format('%I.md_alur', v_schema)) IS NULL THEN
        RAISE NOTICE '372: md_alur tidak ada — lewati migrasi.';
        RETURN;
    END IF;

    FOR r IN EXECUTE format(
        'SELECT * FROM %I.md_alur WHERE alur_active = 1 ORDER BY created_at ASC',
        v_schema
    )
    LOOP
        -- Ambil flag pertama sebagai kunci proses
        v_key := NULL;
        BEGIN
            EXECUTE format(
                $q$ SELECT upper(replace(trim(both '"' from (jsonb_array_elements_text(%L::jsonb))::text), '-', '_')) LIMIT 1 $q$,
                r.alur_flag::text
            ) INTO v_key;
        EXCEPTION WHEN OTHERS THEN
            v_key := NULL;
        END;
        IF v_key IS NULL OR v_key = '' THEN
            v_key := 'LEGACY_' || replace(r.alur_id::text, '-', '');
        END IF;
        -- Normalisasi ke workflow_key dokumen
        IF lower(v_key) IN ('REQUEST', 'request') OR v_key = 'REQUEST' THEN
            v_key := 'PURCHASE_REQUEST_APPROVAL';
        ELSIF v_key IN ('PLAN', 'plan') THEN
            v_key := 'PLAN_ITEM_APPROVAL';
        ELSIF v_key IN ('PROCUREMENT_REQUEST', 'procurement_request') THEN
            v_key := 'PROCUREMENT_REQUEST_APPROVAL';
        ELSIF v_key IN ('VENDOR_ONBOARDING', 'vendor_onboarding') THEN
            v_key := 'VENDOR_ONBOARDING_VERIFICATION';
        ELSE
            -- flag mentah sering lowercase
            IF lower((r.alur_flag->>0)) = 'request' THEN v_key := 'PURCHASE_REQUEST_APPROVAL';
            ELSIF lower((r.alur_flag->>0)) = 'plan' THEN v_key := 'PLAN_ITEM_APPROVAL';
            ELSIF lower((r.alur_flag->>0)) = 'procurement_request' THEN v_key := 'PROCUREMENT_REQUEST_APPROVAL';
            ELSIF lower((r.alur_flag->>0)) = 'vendor_onboarding' THEN v_key := 'VENDOR_ONBOARDING_VERIFICATION';
            ELSE v_key := upper(replace(coalesce(r.alur_flag->>0, 'LEGACY'), '-', '_')) || '_APPROVAL';
            END IF;
        END IF;

        EXECUTE format(
            $sql$
            INSERT INTO %I.workflow_definitions (
                id, tenant_id, workflow_key, name, module_key, is_enabled, created_by, updated_by, created_at, updated_at
            ) VALUES (
                gen_random_uuid(), %L, %L, %L, 'PROCUREMENT', 1, %L, %L, now(), now()
            )
            ON CONFLICT (tenant_id, workflow_key) DO UPDATE
            SET name = EXCLUDED.name, updated_at = now()
            RETURNING id
            $sql$,
            v_schema, r.tenant_id, v_key, r.alur_nama, r.created_by, r.updated_by
        ) INTO v_def;

        EXECUTE format(
            $sql$
            INSERT INTO %I.workflow_versions (
                id, definition_id, tenant_id, version_no, status, published_at, legacy_alur_id, created_by, updated_by, created_at, updated_at
            ) VALUES (
                gen_random_uuid(), %L, %L,
                COALESCE((SELECT max(version_no)+1 FROM %I.workflow_versions WHERE definition_id = %L), 1),
                'published', now(), %L, %L, %L, now(), now()
            )
            RETURNING id
            $sql$,
            v_schema, v_def, r.tenant_id, v_schema, v_def, r.alur_id, r.created_by, r.updated_by
        ) INTO v_ver;

        -- START node
        EXECUTE format(
            $sql$
            INSERT INTO %I.workflow_nodes (id, version_id, tenant_id, node_key, node_type, label, sort_order, is_mandatory, config_json)
            VALUES (gen_random_uuid(), %L, %L, 'START', 'START', 'Mulai', 0, 1, '{}'::jsonb)
            RETURNING id
            $sql$,
            v_schema, v_ver, r.tenant_id
        ) INTO v_start;
        v_prev := v_start;
        v_sort := 0;

        FOR lvl IN EXECUTE format(
            $sql$
            SELECT * FROM %I.md_alur_level
            WHERE alur_id = %L AND alur_level_active = 1 AND tembusan = 0
            ORDER BY alur_level_sort ASC
            $sql$,
            v_schema, r.alur_id
        )
        LOOP
            EXIT WHEN lvl.alur_aksi = 'finish' AND v_sort > 0 AND false; -- finish handled after insert
            v_sort := v_sort + 1;
            v_resolver := 'ORIGIN_ORG_HEAD';
            v_target := '{}'::jsonb;
            IF lvl.alur_step IN ('Jabatan') THEN
                v_resolver := 'POSITION';
                v_target := jsonb_build_object('jabatan_id', lvl.jabatan_id);
            ELSIF lvl.alur_step IN ('Organisasi') THEN
                v_resolver := 'ORIGIN_ORG_HEAD';
                IF lvl.organisasi_id IS NOT NULL THEN
                    v_target := jsonb_build_object('organisasi_id', lvl.organisasi_id);
                END IF;
            ELSIF lvl.alur_step IN ('Level', 'All Level') THEN
                v_resolver := 'ANCESTOR_ORG_HEAD';
                v_target := jsonb_build_object('organisasi_level_id', lvl.organisasi_level_id);
            END IF;

            EXECUTE format(
                $sql$
                INSERT INTO %I.workflow_nodes (id, version_id, tenant_id, node_key, node_type, label, sort_order, is_mandatory, config_json)
                VALUES (gen_random_uuid(), %L, %L, %L, 'APPROVAL', %L, %s, 1, '{}'::jsonb)
                RETURNING id
                $sql$,
                v_schema, v_ver, r.tenant_id,
                'STEP_' || v_sort::text,
                coalesce(lvl.alur_level_deskripsi, 'Persetujuan'),
                v_sort
            ) INTO v_node;

            EXECUTE format(
                $sql$
                INSERT INTO %I.workflow_assignment_policies (id, node_id, tenant_id, resolver_type, target_config_json)
                VALUES (gen_random_uuid(), %L, %L, %L, %L::jsonb)
                $sql$,
                v_schema, v_node, r.tenant_id, v_resolver, v_target::text
            );
            EXECUTE format(
                $sql$
                INSERT INTO %I.workflow_routing_policies (id, node_id, tenant_id, mode)
                VALUES (gen_random_uuid(), %L, %L, 'AUTO')
                $sql$,
                v_schema, v_node, r.tenant_id
            );
            EXECUTE format(
                $sql$
                INSERT INTO %I.workflow_adhoc_policies (id, node_id, tenant_id, allowed_actions_json)
                VALUES (gen_random_uuid(), %L, %L, '["REQUEST_REVIEW","RETURN_FOR_REVISION"]'::jsonb)
                $sql$,
                v_schema, v_node, r.tenant_id
            );
            EXECUTE format(
                $sql$
                INSERT INTO %I.workflow_edges (id, version_id, tenant_id, from_node_id, to_node_id, priority)
                VALUES (gen_random_uuid(), %L, %L, %L, %L, %s)
                $sql$,
                v_schema, v_ver, r.tenant_id, v_prev, v_node, v_sort
            );
            v_prev := v_node;
            EXIT WHEN lvl.alur_aksi = 'finish';
        END LOOP;

        -- END
        EXECUTE format(
            $sql$
            INSERT INTO %I.workflow_nodes (id, version_id, tenant_id, node_key, node_type, label, sort_order, is_mandatory, config_json)
            VALUES (gen_random_uuid(), %L, %L, 'END', 'END', 'Selesai', %s, 1, '{}'::jsonb)
            RETURNING id
            $sql$,
            v_schema, v_ver, r.tenant_id, v_sort + 1
        ) INTO v_node;
        EXECUTE format(
            $sql$
            INSERT INTO %I.workflow_edges (id, version_id, tenant_id, from_node_id, to_node_id, priority)
            VALUES (gen_random_uuid(), %L, %L, %L, %L, %s)
            $sql$,
            v_schema, v_ver, r.tenant_id, v_prev, v_node, v_sort + 1
        );

        -- Routing START AUTO
        EXECUTE format(
            $sql$
            INSERT INTO %I.workflow_routing_policies (id, node_id, tenant_id, mode)
            VALUES (gen_random_uuid(), %L, %L, 'AUTO')
            ON CONFLICT DO NOTHING
            $sql$,
            v_schema, v_start, r.tenant_id
        );
    END LOOP;

    RAISE NOTICE '372: migrasi md_alur → workflow selesai di %.', v_schema;
END $$;
