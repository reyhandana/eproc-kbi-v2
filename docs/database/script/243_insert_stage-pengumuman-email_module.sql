-- =============================================================================
-- 243 — Registrasi modul stage-pengumuman-email (kirim undangan/email)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Menu     : onmenu=0 (modal dari procurement-process)
-- Grup     : developer + tim-pengadaan
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/243_insert_stage-pengumuman-email_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'stage-pengumuman-email';
    v_menu text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT menu FROM %I.fw_modules WHERE module_id = 'stage-pengumuman-edit' $sql$,
        v_schema
    ) INTO v_menu;
    v_menu := COALESCE(v_menu, '011;Procurement Stage;ti ti-route/');

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        VALUES (
            'stage-pengumuman-email',
            'StagePengumumanEmail',
            'Kirim Undangan Email',
            'Kirim undangan/email tahap Pengumuman ke vendor paket — dibuka sebagai modal dari Proses Pengadaan.',
            %L,
            'ti ti-mail',
            1, 0, 'panel', 139,
            md5(random()::text || clock_timestamp()::text),
            NOW(), NOW()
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
    $sql$, v_schema, v_menu);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('stage-pengumuman-email', 'data_list', 'data', 'list', 'Buka form kirim undangan email', 0, NOW(), NOW()),
            ('stage-pengumuman-email', 'email_get', 'email', 'get', 'Muat paket + daftar penerima', 0, NOW(), NOW()),
            ('stage-pengumuman-email', 'email_vendor_add', 'email', 'vendor_add', 'Tambah vendor ke paket + undangan', 1, NOW(), NOW()),
            ('stage-pengumuman-email', 'email_kirim', 'email', 'kirim', 'Kirim email undangan ke vendor terpilih', 1, NOW(), NOW()),
            ('stage-pengumuman-email', 'picklist_vendor', 'picklist', 'vendor', 'Cari master vendor untuk ditambahkan', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, %3$L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;

    RAISE NOTICE '243: stage-pengumuman-email terdaftar (schema %).', v_schema;
END $$;
