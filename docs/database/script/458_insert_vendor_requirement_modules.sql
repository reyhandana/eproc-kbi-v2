-- =============================================================================
-- 458 — RBAC master kelengkapan, master persyaratan, tinjauan kepatuhan
-- Schema: DB_PG_SCHEMA (eproc). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/458_insert_vendor_requirement_modules.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_mid text;
    v_gid text;
    v_groups text[];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Master kelengkapan
    v_mid := 'master-kelengkapan';
    v_groups := ARRAY['developer', 'admin-master-data', 'admin-sistem'];
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        ) VALUES (
            'master-kelengkapan', 'MasterKelengkapan', 'Kelengkapan Vendor',
            'Jenis dokumen penyedia dan aturan verifikasinya.',
            'Master Data', 'ti ti-files', 1, 1, 'tabpanel', 130, NULL, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE SET
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = 1,
            onmenu = 1,
            updated_at = NOW()
    $sql$, v_schema);
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (%L, 'data_list', 'data', 'list', 'Daftar jenis kelengkapan', 0, NOW(), NOW()),
            (%L, 'type_save', 'type', 'save', 'Simpan jenis kelengkapan', 0, NOW(), NOW()),
            (%L, 'group_list', 'group', 'list', 'Daftar kelompok kelengkapan', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO NOTHING
    $sql$, v_schema, v_mid, v_mid, v_mid);

    -- Master persyaratan
    v_mid := 'master-persyaratan';
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        ) VALUES (
            'master-persyaratan', 'MasterPersyaratan', 'Persyaratan Tender',
            'Persyaratan tender, strategi sumber, dan pemetaan ke kelengkapan penyedia.',
            'Master Data', 'ti ti-file-check', 1, 1, 'tabpanel', 131, NULL, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE SET
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = 1,
            onmenu = 1,
            updated_at = NOW()
    $sql$, v_schema);
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (%L, 'data_list', 'data', 'list', 'Daftar persyaratan tender', 0, NOW(), NOW()),
            (%L, 'type_save', 'type', 'save', 'Simpan persyaratan tender', 0, NOW(), NOW()),
            (%L, 'map_save', 'map', 'save', 'Simpan pemetaan kelengkapan', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO NOTHING
    $sql$, v_schema, v_mid, v_mid, v_mid);

    FOREACH v_gid IN ARRAY v_groups LOOP
        FOREACH v_mid IN ARRAY ARRAY['master-kelengkapan', 'master-persyaratan'] LOOP
            EXECUTE format($sql$
                INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
                SELECT %L, %L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$, v_schema, v_gid, v_mid, v_schema, v_gid);
            EXECUTE format($sql$
                INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %L, a.module_id, a.action_id, NOW(), NOW()
                FROM %I.fw_actions a
                WHERE a.module_id = %L
                  AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, v_schema, v_mid, v_schema, v_gid);
        END LOOP;
    END LOOP;

    -- Tinjauan kepatuhan (panel, tidak di menu)
    v_mid := 'vendor-compliance-edit';
    v_groups := ARRAY['developer', 'tim-pengadaan', 'admin-master-data', 'admin-sistem'];
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        ) VALUES (
            'vendor-compliance-edit', 'VendorComplianceEdit', 'Tinjauan Kelengkapan',
            'Tinjau versi dokumen penyedia satu per satu, lalu tetapkan status penyedia.',
            'Manajemen Vendor', 'ti ti-shield-check', 1, 0, 'tabpanel', 40, NULL, NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE SET
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            onmenu = 0,
            onview = 'tabpanel',
            active = 1,
            updated_at = NOW()
    $sql$, v_schema);
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (%L, 'data_list', 'data', 'list', 'Daftar tinjauan', 0, NOW(), NOW()),
            (%L, 'compliance_get', 'compliance', 'get', 'Muat kelengkapan penyedia', 0, NOW(), NOW()),
            (%L, 'dokumen_decide', 'dokumen', 'decide', 'Putuskan satu versi dokumen', 0, NOW(), NOW()),
            (%L, 'vendor_status_set', 'vendor', 'status_set', 'Lanjutkan, tolak, atau kembalikan penyedia', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO NOTHING
    $sql$, v_schema, v_mid, v_mid, v_mid, v_mid);

    FOREACH v_gid IN ARRAY v_groups LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, %L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = %L
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_schema, v_mid, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '458: modul kelengkapan, persyaratan, dan tinjauan kepatuhan terdaftar.';
END $$;
