-- =============================================================================
-- 035 — Registrasi modul eproc-vendor + RBAC (Plan 05 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- module_id : eproc-vendor
-- module    : EprocVendor
--
-- Action IDs mengikuti plan Task 2 (bukan alias Tech Spec §7.1):
--   data_list, vendor_list, vendor_get, vendor_insert, vendor_update,
--   vendor_verify, vendor_blacklist, vendor_skor_submit,
--   vendor_tiket_create, vendor_tiket_resolve
--
-- Assign per action (WHERE EXISTS pada setiap group):
--   developer              → semua action
--   admin-master-data      → data_list, vendor_list, vendor_get, vendor_verify, vendor_tiket_resolve
--   tim-pengadaan          → data_list, vendor_list, vendor_get, vendor_verify,
--                            vendor_blacklist, vendor_skor_submit, vendor_tiket_resolve
--   vendor                 → data_list, vendor_get, vendor_insert, vendor_update, vendor_tiket_create
--   executive              → data_list, vendor_list, vendor_get
--
-- Blacklist mode approval / group approver = fase berikutnya (tidak di skrip ini)
-- Prasyarat: 029 (grup bisnis) + 034 (tabel domain, opsional untuk registrasi fw_*)
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE
-- Setelah eksekusi: restart API bila perlu, login ulang agar permission boot terbarui
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    -- ── fw_modules ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'eproc-vendor',
            'EprocVendor',
            'Manajemen Vendor',
            'Registrasi & profil penyedia, verifikasi, blacklist, penilaian kinerja, dan helpdesk.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-briefcase',
            1,
            1,
            'tabpanel',
            15,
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

    -- ── fw_actions ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('eproc-vendor', 'data_list', 'data', 'list', 'Akses modul manajemen vendor', 0, NOW(), NOW()),
            ('eproc-vendor', 'vendor_list', 'vendor', 'list', 'Daftar vendor (internal)', 0, NOW(), NOW()),
            ('eproc-vendor', 'vendor_get', 'vendor', 'get', 'Detail vendor (own-data untuk group vendor)', 0, NOW(), NOW()),
            ('eproc-vendor', 'vendor_insert', 'vendor', 'insert', 'Registrasi vendor (trx user+vendor+vendor_user)', 1, NOW(), NOW()),
            ('eproc-vendor', 'vendor_update', 'vendor', 'update', 'Ubah profil/dokumen vendor', 1, NOW(), NOW()),
            ('eproc-vendor', 'vendor_verify', 'vendor', 'verify', 'Keputusan verifikasi vendor', 1, NOW(), NOW()),
            ('eproc-vendor', 'vendor_blacklist', 'vendor', 'blacklist', 'Blacklist vendor (MVP mode direct)', 1, NOW(), NOW()),
            ('eproc-vendor', 'vendor_skor_submit', 'vendor_skor', 'submit', 'Submit penilaian kinerja vendor', 1, NOW(), NOW()),
            ('eproc-vendor', 'vendor_tiket_create', 'vendor_tiket', 'create', 'Buat tiket helpdesk vendor', 1, NOW(), NOW()),
            ('eproc-vendor', 'vendor_tiket_resolve', 'vendor_tiket', 'resolve', 'Tindak lanjut / tutup tiket helpdesk', 1, NOW(), NOW())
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

    -- ── fw_group_has_modules — semua group yang punya minimal satu action ──
    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'admin-master-data',
        'tim-pengadaan',
        'vendor',
        'executive'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'eproc-vendor', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    -- ── developer: semua action ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-vendor'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── Matriks RBAC bisnis (selain developer) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v.group_id, 'eproc-vendor', v.action_id, NOW(), NOW()
        FROM (
            VALUES
                ('admin-master-data', 'data_list'),
                ('admin-master-data', 'vendor_list'),
                ('admin-master-data', 'vendor_get'),
                ('admin-master-data', 'vendor_verify'),
                ('admin-master-data', 'vendor_tiket_resolve'),
                ('tim-pengadaan', 'data_list'),
                ('tim-pengadaan', 'vendor_list'),
                ('tim-pengadaan', 'vendor_get'),
                ('tim-pengadaan', 'vendor_verify'),
                ('tim-pengadaan', 'vendor_blacklist'),
                ('tim-pengadaan', 'vendor_skor_submit'),
                ('tim-pengadaan', 'vendor_tiket_resolve'),
                ('vendor', 'data_list'),
                ('vendor', 'vendor_get'),
                ('vendor', 'vendor_insert'),
                ('vendor', 'vendor_update'),
                ('vendor', 'vendor_tiket_create'),
                ('executive', 'data_list'),
                ('executive', 'vendor_list'),
                ('executive', 'vendor_get')
        ) AS v(group_id, action_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups g WHERE g.group_id = v.group_id)
          AND EXISTS (
              SELECT 1 FROM %I.fw_actions a
              WHERE a.module_id = 'eproc-vendor' AND a.action_id = v.action_id
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul eproc-vendor terdaftar di schema %.', v_schema;
END $$;
