-- =============================================================================
-- 039 — Registrasi modul prakondisi + RBAC (Plan 07 Fase 2)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default eproc)
--
-- module_id : prakondisi
-- module    : Prakondisi
--
-- Prasyarat: 029 (grup) + 038 (DDL, opsional untuk fw_*)
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'prakondisi',
            'Prakondisi',
            'Prakondisi Pengadaan',
            'Izin prinsip dan persetujuan anggaran (on/off independen via tenant config).',
            '010;E-Procurement;ti ti-building/',
            'ti ti-certificate',
            1,
            1,
            'tabpanel',
            11,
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
            onmenu = EXCLUDED.onmenu,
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
            ('prakondisi', 'data_list', 'data', 'list', 'Akses modul prakondisi', 0, NOW(), NOW()),
            ('prakondisi', 'prinsip_list', 'prinsip', 'list', 'Daftar izin prinsip', 0, NOW(), NOW()),
            ('prakondisi', 'prinsip_get', 'prinsip', 'get', 'Detail izin prinsip', 0, NOW(), NOW()),
            ('prakondisi', 'prinsip_insert', 'prinsip', 'insert', 'Buat draf izin prinsip', 1, NOW(), NOW()),
            ('prakondisi', 'prinsip_update', 'prinsip', 'update', 'Ubah izin prinsip', 1, NOW(), NOW()),
            ('prakondisi', 'prinsip_submit', 'prinsip', 'submit', 'Ajukan approval izin prinsip', 1, NOW(), NOW()),
            ('prakondisi', 'prinsip_dokumen_list', 'prinsip_dokumen', 'list', 'Daftar dokumen prinsip', 0, NOW(), NOW()),
            ('prakondisi', 'prinsip_dokumen_upsert', 'prinsip_dokumen', 'upsert', 'Tambah/ubah dokumen prinsip', 0, NOW(), NOW()),
            ('prakondisi', 'prinsip_dokumen_delete', 'prinsip_dokumen', 'delete', 'Hapus dokumen prinsip', 0, NOW(), NOW()),
            ('prakondisi', 'anggaran_list', 'anggaran', 'list', 'Daftar persetujuan anggaran', 0, NOW(), NOW()),
            ('prakondisi', 'anggaran_get', 'anggaran', 'get', 'Detail persetujuan anggaran', 0, NOW(), NOW()),
            ('prakondisi', 'anggaran_insert', 'anggaran', 'insert', 'Buat draf anggaran', 1, NOW(), NOW()),
            ('prakondisi', 'anggaran_update', 'anggaran', 'update', 'Ubah anggaran', 1, NOW(), NOW()),
            ('prakondisi', 'anggaran_submit', 'anggaran', 'submit', 'Ajukan approval anggaran', 1, NOW(), NOW()),
            ('prakondisi', 'anggaran_dokumen_list', 'anggaran_dokumen', 'list', 'Daftar dokumen anggaran', 0, NOW(), NOW()),
            ('prakondisi', 'anggaran_dokumen_upsert', 'anggaran_dokumen', 'upsert', 'Tambah/ubah dokumen anggaran', 0, NOW(), NOW()),
            ('prakondisi', 'anggaran_dokumen_delete', 'anggaran_dokumen', 'delete', 'Hapus dokumen anggaran', 0, NOW(), NOW())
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

    -- developer: semua
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'developer', 'prakondisi', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_schema
    );
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'prakondisi'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- unit-pemohon: mutate
    v_gid := 'unit-pemohon';
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, 'prakondisi', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_gid
    );
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT %L, a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'prakondisi'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_schema, v_gid
    );

    -- approver / tim-pengadaan / admin-sistem: baca
    FOREACH v_gid IN ARRAY ARRAY['approver', 'tim-pengadaan', 'admin-sistem']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'prakondisi', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'prakondisi'
              AND a.action_id IN (
                  'data_list',
                  'prinsip_list', 'prinsip_get', 'prinsip_dokumen_list',
                  'anggaran_list', 'anggaran_get', 'anggaran_dokumen_list'
              )
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE 'Modul prakondisi terdaftar di schema %.', v_schema;
END $$;
