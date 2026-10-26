-- =============================================================================
-- 368 — Registrasi modul paket-agenda (Agenda Pengadaan) + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Menu: 011;Procurement, sort_order 23 (setelah paket-kalender)
--
-- Actions: data_list, agenda_get, agenda_insert, agenda_update, agenda_delete,
--          paket_picklist
-- Grant semua action → developer, tim-pengadaan
-- Grant hanya data_list → executive, admin-sistem
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/368_insert_paket-agenda_module.sql
-- Setelah sukses: login ulang agar izin boot terbarui.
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

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL
       OR to_regclass(format('%I.fw_actions', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel framework pada schema % belum tersedia.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, created_at, updated_at
        ) VALUES (
            'paket-agenda',
            'PaketAgenda',
            'Agenda Pengadaan',
            'Kalender jadwal tahap paket dan kegiatan manual tim pengadaan.',
            '011;Procurement;ti ti-building/',
            'ti ti-calendar-plus',
            1, 1, 'tabpanel', 23, NOW(), NOW()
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
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-agenda', 'data_list', 'data', 'list', 'Akses kalender agenda pengadaan', 0, NOW(), NOW()),
            ('paket-agenda', 'agenda_get', 'agenda', 'get', 'Detail kegiatan agenda manual', 0, NOW(), NOW()),
            ('paket-agenda', 'agenda_insert', 'agenda', 'insert', 'Tambah kegiatan agenda manual', 1, NOW(), NOW()),
            ('paket-agenda', 'agenda_update', 'agenda', 'update', 'Ubah kegiatan agenda manual', 1, NOW(), NOW()),
            ('paket-agenda', 'agenda_delete', 'agenda', 'delete', 'Hapus kegiatan agenda manual', 1, NOW(), NOW()),
            ('paket-agenda', 'paket_picklist', 'paket', 'picklist', 'Pilihan paket untuk form kegiatan', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'executive', 'admin-sistem']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'paket-agenda', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'paket-agenda'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    FOREACH v_gid IN ARRAY ARRAY['executive', 'admin-sistem']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'paket-agenda'
              AND a.action_id = 'data_list'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '368: paket-agenda terdaftar pada schema %; grup yang belum ada dilewati.', v_schema;
END $$;
