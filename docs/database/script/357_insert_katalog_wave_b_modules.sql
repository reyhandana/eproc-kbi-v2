-- =============================================================================
-- 357 — Gelombang B e-katalog: penawaran (RFQ) + action create/respond/decide
--
-- Prasyarat: 347 (menu stub), 355 (DDL), 356 (wave A).
-- Schema: DB_PG_SCHEMA (eproc). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/357_insert_katalog_wave_b_modules.sql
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
                'katalog-penawaran-view', 'KatalogPenawaranView', 'Detail Penawaran',
                'Detail permintaan penawaran katalog: bandingkan jawaban dan putuskan penyedia.',
                '016;E-Katalog;ti ti-shopping-cart/', 'ti ti-eye',
                1, 0, 'panel', 31, NOW(), NOW()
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

    -- Pastikan menu stub penawaran tetap aktif
    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET description = 'Kelola permintaan penawaran (RFQ) multi-vendor dari e-katalog.',
            updated_at = NOW()
        WHERE module_id = 'katalog-penawaran'
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET description = 'Inbox permintaan penawaran katalog yang ditujukan kepada penyedia Anda.',
            updated_at = NOW()
        WHERE module_id = 'vendor-katalog-penawaran'
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            -- katalog-penawaran (pembeli list)
            ('katalog-penawaran', 'penawaran_list', 'penawaran', 'list', 'Daftar RFQ e-katalog', 0, NOW(), NOW()),
            ('katalog-penawaran', 'penawaran_get', 'penawaran', 'get', 'Detail ringkas RFQ', 0, NOW(), NOW()),
            ('katalog-penawaran', 'penawaran_cancel', 'penawaran', 'cancel', 'Batalkan RFQ', 1, NOW(), NOW()),
            -- katalog-penawaran-view
            ('katalog-penawaran-view', 'data_list', 'data', 'list', 'Akses detail penawaran', 0, NOW(), NOW()),
            ('katalog-penawaran-view', 'penawaran_get', 'penawaran', 'get', 'Detail RFQ + jawaban', 0, NOW(), NOW()),
            ('katalog-penawaran-view', 'penawaran_decide', 'penawaran', 'decide', 'Terima / tolak / minta revisi', 1, NOW(), NOW()),
            ('katalog-penawaran-view', 'penawaran_cancel', 'penawaran', 'cancel', 'Batalkan RFQ', 1, NOW(), NOW()),
            -- marketplace-view: buat RFQ
            ('katalog-marketplace-view', 'penawaran_create', 'penawaran', 'create', 'Buat RFQ dari produk marketplace', 1, NOW(), NOW()),
            -- vendor inbox
            ('vendor-katalog-penawaran', 'penawaran_list', 'penawaran', 'list', 'Inbox RFQ milik penyedia', 0, NOW(), NOW()),
            ('vendor-katalog-penawaran', 'penawaran_get', 'penawaran', 'get', 'Detail undangan RFQ', 0, NOW(), NOW()),
            ('vendor-katalog-penawaran', 'penawaran_respond', 'penawaran', 'respond', 'Kirim harga / jawab RFQ', 1, NOW(), NOW()),
            ('vendor-katalog-penawaran', 'penawaran_reject', 'penawaran', 'reject', 'Tolak undangan RFQ', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    -- developer: semua modul wave B terkait
    FOR r IN
        SELECT unnest(ARRAY[
            'katalog-penawaran', 'katalog-penawaran-view',
            'katalog-marketplace-view', 'vendor-katalog-penawaran'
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

    -- pembeli: unit-pemohon + tim-pengadaan
    FOREACH v_gid IN ARRAY ARRAY['unit-pemohon', 'tim-pengadaan']
    LOOP
        FOR r IN
            SELECT unnest(ARRAY[
                'katalog-penawaran', 'katalog-penawaran-view', 'katalog-marketplace-view'
            ]) AS module_id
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

    -- vendor inbox
    FOREACH v_gid IN ARRAY ARRAY['vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'vendor-katalog-penawaran', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'vendor-katalog-penawaran'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '357: wave B penawaran e-katalog siap di schema %', v_schema;
END $$;
