-- =============================================================================
-- 219 — Registrasi modul procurement-paket-view (detail paket, onmenu=0)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: modul procurement-request (139), tabel proc_req
-- Menu     : sama grup Pre Procurement / Procurement; onmenu=0 (panel tab)
-- Grup     : developer + tim-pengadaan (penuh); executive (baca get); approver dicabut skrip 402
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/219_insert_procurement-paket-view_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'procurement-paket-view';
    v_menu text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT menu FROM %I.fw_modules WHERE module_id = 'procurement-request' $sql$,
        v_schema
    ) INTO v_menu;
    v_menu := COALESCE(v_menu, '011;Pre Procurement;ti ti-clipboard/');

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        VALUES (
            'procurement-paket-view',
            'ProcurementPaketView',
            'Detail Paket Pengadaan',
            'Profil detail paket pengadaan (ProcReq) — dibuka sebagai tab dari daftar atau modul lain.',
            %L,
            'ti ti-file-search',
            1, 0, 'panel', 137,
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
            ('procurement-paket-view', 'data_list', 'data', 'list', 'Buka detail paket', 0, NOW(), NOW()),
            ('procurement-paket-view', 'proc_req_get', 'proc_req', 'get', 'Muat detail paket + riwayat sejak PR', 0, NOW(), NOW()),
            ('procurement-paket-view', 'proc_req_submit', 'proc_req', 'submit', 'Ajukan persetujuan dari detail', 1, NOW(), NOW()),
            ('procurement-paket-view', 'proc_req_delete', 'proc_req', 'delete', 'Hapus paket dari detail', 1, NOW(), NOW()),
            ('procurement-paket-view', 'proc_req_cancel', 'proc_req', 'cancel', 'Batalkan paket dari detail', 1, NOW(), NOW())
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

    FOREACH v_gid IN ARRAY ARRAY['executive']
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
              AND a.action_id IN ('data_list', 'proc_req_get')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;
END $$;
