-- =============================================================================
-- 358 — Gelombang C e-katalog: kontrak katalog list/view + status actions
--
-- Prasyarat: 347, 355, 356, 357.
-- Schema: DB_PG_SCHEMA (eproc). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/358_insert_katalog_wave_c_modules.sql
-- Setelah sukses: login ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    r record;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, created_at, updated_at
        ) VALUES
            (
                'katalog-kontrak-view', 'KatalogKontrakView', 'Detail Kontrak Katalog',
                'Detail kontrak e-katalog: baris item, status, dan dokumen.',
                '016;E-Katalog;ti ti-shopping-cart/', 'ti ti-eye',
                1, 0, 'panel', 41, NOW(), NOW()
            )
        ON CONFLICT (module_id) DO UPDATE SET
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
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET description = 'Kontrak e-katalog dari pembelian langsung atau hasil penawaran.',
            updated_at = NOW()
        WHERE module_id = 'katalog-kontrak'
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET description = 'Kontrak e-katalog milik penyedia Anda.',
            updated_at = NOW()
        WHERE module_id = 'vendor-katalog-kontrak'
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('katalog-kontrak', 'kontrak_list', 'kontrak', 'list', 'Daftar kontrak katalog (pembeli)', 0, NOW(), NOW()),
            ('katalog-kontrak', 'kontrak_get', 'kontrak', 'get', 'Detail ringkas kontrak', 0, NOW(), NOW()),
            ('katalog-kontrak-view', 'data_list', 'data', 'list', 'Akses detail kontrak', 0, NOW(), NOW()),
            ('katalog-kontrak-view', 'kontrak_get', 'kontrak', 'get', 'Detail kontrak + item', 0, NOW(), NOW()),
            ('katalog-kontrak-view', 'kontrak_complete', 'kontrak', 'complete', 'Selesaikan kontrak aktif', 1, NOW(), NOW()),
            ('katalog-kontrak-view', 'kontrak_cancel', 'kontrak', 'cancel', 'Batalkan kontrak', 1, NOW(), NOW()),
            ('vendor-katalog-kontrak', 'kontrak_list', 'kontrak', 'list', 'Daftar kontrak milik penyedia', 0, NOW(), NOW()),
            ('vendor-katalog-kontrak', 'kontrak_get', 'kontrak', 'get', 'Detail kontrak milik penyedia', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOR r IN
        SELECT unnest(ARRAY[
            'katalog-kontrak', 'katalog-kontrak-view', 'vendor-katalog-kontrak'
        ]) AS module_id
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT 'developer', %2$L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'developer')
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, r.module_id);

        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %2$L
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'developer')
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, r.module_id);
    END LOOP;

    FOREACH v_gid IN ARRAY ARRAY['unit-pemohon', 'tim-pengadaan']
    LOOP
        FOR r IN
            SELECT unnest(ARRAY['katalog-kontrak', 'katalog-kontrak-view']) AS module_id
        LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
                SELECT %2$L, %3$L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$, v_schema, v_gid, r.module_id);

            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
                FROM %1$I.fw_actions a
                WHERE a.module_id = %3$L
                  AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, r.module_id);
        END LOOP;
    END LOOP;

    FOREACH v_gid IN ARRAY ARRAY['vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'vendor-katalog-kontrak', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'vendor-katalog-kontrak'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '358: wave C kontrak e-katalog siap di schema %', v_schema;
END $$;
