-- =============================================================================
-- 231 — Registrasi modul stage-pengumuman-edit (form ubah tahap Pengumuman)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: modul procurement-process, tabel paket + paket_tahap
-- Menu     : onmenu=0 (panel tab); dibuka dari kertas kerja tahap Pengumuman
-- Grup     : developer + tim-pengadaan (penuh)
-- Aksi     : data_list, pengumuman_get (baca konteks form; simpan menyusul)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/231_insert_stage-pengumuman-edit_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'stage-pengumuman-edit';
    v_menu text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT menu FROM %I.fw_modules WHERE module_id = 'procurement-process' $sql$,
        v_schema
    ) INTO v_menu;
    v_menu := COALESCE(v_menu, '011;Pre Procurement;ti ti-clipboard/');

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        VALUES (
            'stage-pengumuman-edit',
            'StagePengumumanEdit',
            'Ubah Pengumuman',
            'Form ubah tahap Pengumuman (kertas kerja) — dibuka sebagai tab dari Proses Pengadaan.',
            %L,
            'ti ti-speakerphone',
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
            ('stage-pengumuman-edit', 'data_list', 'data', 'list', 'Buka form ubah pengumuman', 0, NOW(), NOW()),
            ('stage-pengumuman-edit', 'pengumuman_get', 'pengumuman', 'get', 'Muat konteks paket + tahap pengumuman untuk form', 0, NOW(), NOW())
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
END $$;
