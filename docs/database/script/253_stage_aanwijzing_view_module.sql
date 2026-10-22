-- =============================================================================
-- 253 — Registrasi modul stage-aanwijzing-view (detail sesi aanwijzing, hanya baca, dibuka sebagai modal)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default skrip: eproc) — sama dengan search_path koneksi Node.
-- Prasyarat: 045 (aanwijzing), 250 (aanwijzing_sesi), 251 (aanwijzing_ba), modul procurement-process
-- Perubahan:
--   • fw_modules: stage-aanwijzing-view (onmenu=0, onview=panel; dibuka dari Riwayat Aanwijzing di kertas kerja)
--   • fw_actions: data_list, view_get
--   • Hak: developer + tim-pengadaan (penuh)
--
-- Idempoten. Eksekusi setelah konfirmasi (target + skrip):
--   psql -v ON_ERROR_STOP=1 -c "SELECT set_config('app.schema','eproc',false);" -f docs/database/script/253_stage_aanwijzing_view_module.sql
-- Setelah sukses: restart API / login ulang bila RBAC belum terbaca.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mid text := 'stage-aanwijzing-view';
    v_gid text;
    v_menu text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Menu mengikuti induk (procurement-process).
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
            'stage-aanwijzing-view',
            'StageAanwijzingView',
            'Detail Aanwijzing',
            'Detail sesi aanwijzing (informasi, jadwal, aktual, undangan, peserta hadir, berita acara) — dibuka sebagai dialog dari Riwayat Aanwijzing.',
            %L,
            'ti ti-eye',
            1, 0, 'panel', 143,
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
            ('stage-aanwijzing-view', 'data_list', 'data', 'list', 'Buka detail sesi aanwijzing', 0, NOW(), NOW()),
            ('stage-aanwijzing-view', 'view_get', 'view', 'get', 'Baca detail sesi aanwijzing (hanya baca)', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    -- developer (wajib) + tim-pengadaan: modul + semua action.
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

    RAISE NOTICE '253: modul stage-aanwijzing-view siap (schema %).', v_schema;
END $$;
