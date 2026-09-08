-- =============================================================================
-- 080 — Registrasi modul usulan-edit + usulan-view (drill-down dari usulan)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- usulan-edit : onmenu=0, onview=modal — wizard buat/ubah
-- usulan-view : onmenu=0, onview=tabpanel — profil baca (tab multi-instance di klien)
--
-- Prasyarat: 041_insert_usulan_module.sql (modul daftar + grup bisnis)
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE
-- Setelah eksekusi: restart API bila perlu, login ulang agar permission boot terbarui
-- Eksekusi manual user — jangan dijalankan oleh agent tanpa konfirmasi target + skrip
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
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    -- ── usulan-edit ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'usulan-edit',
            'UsulanEdit',
            'Buat / Ubah Usulan',
            'Wizard buat dan ubah usulan pengadaan — dibuka sebagai dialog dari daftar atau profil.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-pencil',
            1,
            0,
            'modal',
            130,
            '{"modal":{"size":"module","maximizable":true}}'::json,
            NOW(),
            NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = EXCLUDED.active,
            onmenu = 0,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            meta = EXCLUDED.meta,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('usulan-edit', 'data_list', 'data', 'list', 'Akses wizard usulan', 0, NOW(), NOW()),
            ('usulan-edit', 'usulan_get', 'usulan', 'get', 'Muat usulan untuk form', 0, NOW(), NOW()),
            ('usulan-edit', 'usulan_insert', 'usulan', 'insert', 'Buat usulan draft', 1, NOW(), NOW()),
            ('usulan-edit', 'usulan_update', 'usulan', 'update', 'Ubah usulan draft/dikembalikan', 1, NOW(), NOW()),
            ('usulan-edit', 'usulan_submit', 'usulan', 'submit', 'Submit usulan → approval', 1, NOW(), NOW()),
            ('usulan-edit', 'usulan_tim_sync', 'usulan_tim', 'sync', 'Sinkron anggota tim usulan', 1, NOW(), NOW()),
            ('usulan-edit', 'usulan_vendor_add', 'usulan_vendor', 'add', 'Undang vendor ke usulan', 1, NOW(), NOW()),
            ('usulan-edit', 'usulan_vendor_remove', 'usulan_vendor', 'remove', 'Hapus undangan vendor', 1, NOW(), NOW()),
            ('usulan-edit', 'usulan_dokumen_list', 'usulan_dokumen', 'list', 'Daftar lampiran usulan', 0, NOW(), NOW()),
            ('usulan-edit', 'usulan_dokumen_insert', 'usulan_dokumen', 'insert', 'Tambah lampiran usulan', 1, NOW(), NOW()),
            ('usulan-edit', 'usulan_dokumen_delete', 'usulan_dokumen', 'delete', 'Hapus lampiran usulan', 1, NOW(), NOW()),
            ('usulan-edit', 'usulan_metode_picklist', 'usulan', 'metode_picklist', 'Picklist metode pengadaan', 0, NOW(), NOW()),
            ('usulan-edit', 'usulan_vendor_picklist', 'usulan', 'vendor_picklist', 'Picklist vendor aktif', 0, NOW(), NOW()),
            ('usulan-edit', 'usulan_rencana_item_picklist', 'usulan', 'rencana_item_picklist', 'Picklist item rencana aktif', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── usulan-view ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'usulan-view',
            'UsulanView',
            'Detail Usulan',
            'Profil baca usulan pengadaan — dibuka sebagai tab dari daftar.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-file-search',
            1,
            0,
            'tabpanel',
            131,
            NULL,
            NOW(),
            NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = EXCLUDED.active,
            onmenu = 0,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('usulan-view', 'data_list', 'data', 'list', 'Akses profil usulan', 0, NOW(), NOW()),
            ('usulan-view', 'usulan_get', 'usulan', 'get', 'Detail usulan + dokumen/tim/vendor', 0, NOW(), NOW()),
            ('usulan-view', 'usulan_submit', 'usulan', 'submit', 'Submit usulan dari profil', 1, NOW(), NOW()),
            ('usulan-view', 'usulan_dokumen_list', 'usulan_dokumen', 'list', 'Daftar lampiran usulan', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── fw_group_has_modules (kedua modul) ──
    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'unit-pemohon',
        'approver',
        'keu',
        'kepatuhan',
        'tim-pengadaan'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'usulan-edit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'usulan-view', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    -- ── developer: semua action kedua modul ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id IN ('usulan-edit', 'usulan-view')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── Matriks RBAC bisnis: usulan-edit ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v.group_id, 'usulan-edit', v.action_id, NOW(), NOW()
        FROM (
            VALUES
                ('unit-pemohon', 'data_list'),
                ('unit-pemohon', 'usulan_get'),
                ('unit-pemohon', 'usulan_insert'),
                ('unit-pemohon', 'usulan_update'),
                ('unit-pemohon', 'usulan_submit'),
                ('unit-pemohon', 'usulan_tim_sync'),
                ('unit-pemohon', 'usulan_vendor_add'),
                ('unit-pemohon', 'usulan_vendor_remove'),
                ('unit-pemohon', 'usulan_dokumen_list'),
                ('unit-pemohon', 'usulan_dokumen_insert'),
                ('unit-pemohon', 'usulan_dokumen_delete'),
                ('unit-pemohon', 'usulan_metode_picklist'),
                ('unit-pemohon', 'usulan_vendor_picklist'),
                ('unit-pemohon', 'usulan_rencana_item_picklist'),
                ('approver', 'data_list'),
                ('approver', 'usulan_get'),
                ('approver', 'usulan_dokumen_list'),
                ('approver', 'usulan_metode_picklist'),
                ('approver', 'usulan_vendor_picklist'),
                ('approver', 'usulan_rencana_item_picklist'),
                ('keu', 'data_list'),
                ('keu', 'usulan_get'),
                ('keu', 'usulan_dokumen_list'),
                ('keu', 'usulan_metode_picklist'),
                ('keu', 'usulan_vendor_picklist'),
                ('keu', 'usulan_rencana_item_picklist'),
                ('kepatuhan', 'data_list'),
                ('kepatuhan', 'usulan_get'),
                ('kepatuhan', 'usulan_dokumen_list'),
                ('kepatuhan', 'usulan_metode_picklist'),
                ('kepatuhan', 'usulan_vendor_picklist'),
                ('kepatuhan', 'usulan_rencana_item_picklist'),
                ('tim-pengadaan', 'data_list'),
                ('tim-pengadaan', 'usulan_get'),
                ('tim-pengadaan', 'usulan_dokumen_list'),
                ('tim-pengadaan', 'usulan_metode_picklist'),
                ('tim-pengadaan', 'usulan_vendor_picklist'),
                ('tim-pengadaan', 'usulan_rencana_item_picklist')
        ) AS v(group_id, action_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups g WHERE g.group_id = v.group_id)
          AND EXISTS (
              SELECT 1 FROM %I.fw_actions a
              WHERE a.module_id = 'usulan-edit' AND a.action_id = v.action_id
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── Matriks RBAC bisnis: usulan-view ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v.group_id, 'usulan-view', v.action_id, NOW(), NOW()
        FROM (
            VALUES
                ('unit-pemohon', 'data_list'),
                ('unit-pemohon', 'usulan_get'),
                ('unit-pemohon', 'usulan_submit'),
                ('unit-pemohon', 'usulan_dokumen_list'),
                ('approver', 'data_list'),
                ('approver', 'usulan_get'),
                ('approver', 'usulan_dokumen_list'),
                ('keu', 'data_list'),
                ('keu', 'usulan_get'),
                ('keu', 'usulan_dokumen_list'),
                ('kepatuhan', 'data_list'),
                ('kepatuhan', 'usulan_get'),
                ('kepatuhan', 'usulan_dokumen_list'),
                ('tim-pengadaan', 'data_list'),
                ('tim-pengadaan', 'usulan_get'),
                ('tim-pengadaan', 'usulan_dokumen_list')
        ) AS v(group_id, action_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups g WHERE g.group_id = v.group_id)
          AND EXISTS (
              SELECT 1 FROM %I.fw_actions a
              WHERE a.module_id = 'usulan-view' AND a.action_id = v.action_id
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul usulan-edit dan usulan-view terdaftar di schema %.', v_schema;
END $$;
