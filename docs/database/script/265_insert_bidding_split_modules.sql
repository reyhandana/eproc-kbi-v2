-- =============================================================================
-- 265 — Registrasi pecah modul Bidding: stage-bidding-edit, vendor-bidding,
--       vendor-bidding-edit
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: stage-bidding (262), procurement-process penawaran (263)
--
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/265_insert_bidding_split_modules.sql
-- Setelah sukses: restart API, login ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_menu text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT menu FROM %I.fw_modules WHERE module_id = 'stage-bidding' $sql$,
        v_schema
    ) INTO v_menu;
    v_menu := COALESCE(v_menu, '011;Pre Procurement;ti ti-clipboard/');

    -- ── stage-bidding-edit (panitia, onmenu=0) ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        VALUES (
            'stage-bidding-edit',
            'StageBiddingEdit',
            'Pemeriksaan Bidding',
            'Form pemeriksaan kelengkapan penawaran — dibuka sebagai tab dari Bidding.',
            %L,
            'ti ti-clipboard-check',
            1, 0, 'panel', 152,
            md5(random()::text || clock_timestamp()::text),
            NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET module = EXCLUDED.module, name = EXCLUDED.name, description = EXCLUDED.description,
            menu = EXCLUDED.menu, icon = EXCLUDED.icon, active = 1, onmenu = 0, onview = 'panel',
            sort_order = EXCLUDED.sort_order, updated_at = NOW()
    $sql$, v_schema, v_menu);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('stage-bidding-edit', 'data_list', 'data', 'list', 'Buka form pemeriksaan', 0, NOW(), NOW()),
            ('stage-bidding-edit', 'penawaran_periksa_get', 'penawaran', 'periksa_get', 'Detail pemeriksaan penyedia', 0, NOW(), NOW()),
            ('stage-bidding-edit', 'penawaran_dokumen_verifikasi', 'penawaran', 'dokumen_verifikasi', 'Verifikasi dokumen', 1, NOW(), NOW()),
            ('stage-bidding-edit', 'penawaran_rincian_set', 'penawaran', 'rincian_set', 'Rincian harga', 1, NOW(), NOW()),
            ('stage-bidding-edit', 'penawaran_harga_koreksi', 'penawaran', 'harga_koreksi', 'Koreksi harga/TKDN', 1, NOW(), NOW()),
            ('stage-bidding-edit', 'penawaran_periksa_set', 'penawaran', 'periksa_set', 'Keputusan pemeriksaan', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action, description = EXCLUDED.description,
            log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'stage-bidding-edit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'stage-bidding-edit'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- ── vendor-bidding (menu vendor) ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        VALUES (
            'vendor-bidding',
            'VendorBidding',
            'Bidding (Vendor)',
            'Portal penyedia: daftar tahap Bidding yang diikuti dan status penawaran.',
            %L,
            'ti ti-file-invoice',
            1, 1, 'tabpanel', 153,
            md5(random()::text || clock_timestamp()::text),
            NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET module = EXCLUDED.module, name = EXCLUDED.name, description = EXCLUDED.description,
            menu = EXCLUDED.menu, icon = EXCLUDED.icon, active = 1, onmenu = 1, onview = 'tabpanel',
            sort_order = EXCLUDED.sort_order, updated_at = NOW()
    $sql$, v_schema, v_menu);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-bidding', 'data_list', 'data', 'list', 'Buka modul', 0, NOW(), NOW()),
            ('vendor-bidding', 'penawaran_list', 'penawaran', 'list', 'Daftar tahap Bidding own-data', 0, NOW(), NOW()),
            ('vendor-bidding', 'penawaran_get', 'penawaran', 'get', 'Detail tahap own-data', 0, NOW(), NOW()),
            ('vendor-bidding', 'penawaran_submit', 'penawaran', 'submit', 'Kirim penawaran', 1, NOW(), NOW()),
            ('vendor-bidding', 'penawaran_dokumen_upload', 'penawaran', 'dokumen_upload', 'Unggah dokumen', 1, NOW(), NOW()),
            ('vendor-bidding', 'penawaran_rincian_import', 'penawaran', 'rincian_import', 'Impor rincian', 0, NOW(), NOW()),
            ('vendor-bidding', 'penawaran_rincian_template', 'penawaran', 'rincian_template', 'Template rincian', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action, description = EXCLUDED.description,
            log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'vendor-bidding', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'vendor-bidding'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- ── vendor-bidding-edit (form, onmenu=0) ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        VALUES (
            'vendor-bidding-edit',
            'VendorBiddingEdit',
            'Kirim Penawaran',
            'Form kirim/revisi penawaran elektronik — dibuka sebagai tab dari Bidding Vendor.',
            %L,
            'ti ti-upload',
            1, 0, 'panel', 154,
            md5(random()::text || clock_timestamp()::text),
            NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET module = EXCLUDED.module, name = EXCLUDED.name, description = EXCLUDED.description,
            menu = EXCLUDED.menu, icon = EXCLUDED.icon, active = 1, onmenu = 0, onview = 'panel',
            sort_order = EXCLUDED.sort_order, updated_at = NOW()
    $sql$, v_schema, v_menu);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('vendor-bidding-edit', 'data_list', 'data', 'list', 'Buka form kirim', 0, NOW(), NOW()),
            ('vendor-bidding-edit', 'penawaran_get', 'penawaran', 'get', 'Konteks tahap', 0, NOW(), NOW()),
            ('vendor-bidding-edit', 'penawaran_submit', 'penawaran', 'submit', 'Kirim penawaran', 1, NOW(), NOW()),
            ('vendor-bidding-edit', 'penawaran_dokumen_upload', 'penawaran', 'dokumen_upload', 'Unggah dokumen', 1, NOW(), NOW()),
            ('vendor-bidding-edit', 'penawaran_rincian_import', 'penawaran', 'rincian_import', 'Impor rincian', 0, NOW(), NOW()),
            ('vendor-bidding-edit', 'penawaran_rincian_template', 'penawaran', 'rincian_template', 'Template rincian', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action, description = EXCLUDED.description,
            log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'vendor-bidding-edit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'vendor-bidding-edit'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;
END $$;
