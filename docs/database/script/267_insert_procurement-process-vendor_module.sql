-- =============================================================================
-- 267 — Registrasi modul procurement-process-vendor (Kertas Kerja Penyedia, onmenu=0)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: tabel paket + paket_tahap + tender_undangan; modul paket-pekerjaan
-- Menu     : sama grup dengan paket-pekerjaan; onmenu=0 (panel tab, dibuka dari
--            tombol "Ikuti Tahapan" / composable useProcurementProcessVendor)
-- Grup     : developer + vendor (bukan tim-pengadaan)
-- Aksi     : data_list, proses_get (baca tahapan own-data). Tanpa tahap_buka/tutup.
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/267_insert_procurement-process-vendor_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'procurement-process-vendor';
    v_menu text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT menu FROM %I.fw_modules WHERE module_id = 'paket-pekerjaan' $sql$,
        v_schema
    ) INTO v_menu;
    v_menu := COALESCE(v_menu, '010;E-Procurement;ti ti-briefcase/');

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        VALUES (
            'procurement-process-vendor',
            'ProcurementProcessVendor',
            'Proses Pengadaan (Penyedia)',
            'Kertas kerja pengadaan sisi penyedia — timeline tahap dan pintasan modul kerja; dibuka sebagai tab dari Paket Saya.',
            %L,
            'ti ti-sitemap',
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
            ('procurement-process-vendor', 'data_list', 'data', 'list', 'Buka kertas kerja pengadaan penyedia', 0, NOW(), NOW()),
            ('procurement-process-vendor', 'proses_get', 'proses', 'get', 'Muat paket + tahapan own-data untuk kertas kerja penyedia', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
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
