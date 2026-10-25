-- =============================================================================
-- 326 — Registrasi modul presentation (Penjelasan Sistem) + RBAC
--
-- Target PostgreSQL:
--   host     : dari DB_HOST di apps/api/.env
--   database : dari DB_NAME di apps/api/.env
--   schema   : DB_PG_SCHEMA=eproc (apps/api/.env)
--
-- Menu : 004;Penjelasan;ti ti-sitemap/ · sort_order 10
-- Action: data_list (baca halaman penjelasan)
-- Grup  : developer dan seluruh grup bisnis e-Procurement yang sudah ada.
--        Grup yang belum ada dilewati (WHERE EXISTS).
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit terpisah.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/326_insert_presentation_module.sql
-- Setelah sukses: login ulang agar menu dan izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc' -- v_schema_default; samakan dengan DB_PG_SCHEMA
    );
    v_gid text;
    v_mid text := 'presentation';
    v_menu text := '004;Penjelasan;ti ti-sitemap/';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL
       OR to_regclass(format('%I.fw_actions', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel framework pada schema % belum tersedia.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'presentation',
            'Presentation',
            'Penjelasan Sistem',
            'Peta alur kerja, daftar modul, dan peran tiap aktor di e-Procurement.',
            %L,
            'ti ti-sitemap',
            1,
            1,
            'tabpanel',
            10,
            NULL,
            NOW(),
            NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET module = EXCLUDED.module,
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
        v_schema,
        v_menu
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (
            module_id, action_id, "option", action, description, log, created_at, updated_at
        )
        VALUES
            ('presentation', 'data_list', 'data', 'list', 'Membuka halaman penjelasan sistem', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'admin-sistem',
        'admin-master-data',
        'unit-pemohon',
        'approver',
        'tim-pengadaan',
        'keu',
        'kepatuhan',
        'tim-pemeriksa',
        'legal',
        'pemeriksa-bast',
        'vendor',
        'executive',
        'contract-owner',
        'pengawas-teknis',
        'penilai-vendor'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, %3$L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_mid
        );

        EXECUTE format(
            $sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_mid
        );
    END LOOP;
END $$;
