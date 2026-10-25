-- =============================================================================
-- 334 — Modul helpdesk, helpdesk-vendor, helpdesk-edit, helpdesk-view
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Prasyarat: 333 (tabel helpdesk)
-- Pengadaan : developer, admin-sistem, tim-pengadaan, admin-master-data
-- Penyedia  : vendor (daftar, ajuan, balasan, buka kembali)
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/334_insert_helpdesk_modules.sql
-- Setelah sukses: login ulang agar menu dan izin termuat.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, created_at, updated_at
        ) VALUES
            (
                'helpdesk', 'Helpdesk', 'Helpdesk',
                'Tindak lanjut tiket dari penyedia.',
                '012;Komunikasi;ti ti-file-text/', 'ti ti-ticket', 1, 1, 'tabpanel', 23, NOW(), NOW()
            ),
            (
                'helpdesk-vendor', 'HelpdeskVendor', 'Helpdesk penyedia',
                'Ajukan dan pantau tiket Anda ke tim pengadaan.',
                '015;Portal Vendor;ti ti-briefcase/', 'ti ti-ticket', 1, 1, 'tabpanel', 6, NOW(), NOW()
            ),
            (
                'helpdesk-edit', 'HelpdeskEdit', 'Ajukan tiket',
                'Form tiket helpdesk penyedia.',
                '015;Portal Vendor;ti ti-briefcase/', 'ti ti-pencil', 1, 0, 'panel', 44, NOW(), NOW()
            ),
            (
                'helpdesk-view', 'HelpdeskView', 'Detail tiket',
                'Percakapan dan status tiket helpdesk.',
                '012;Komunikasi;ti ti-file-text/', 'ti ti-eye', 1, 0, 'panel', 24, NOW(), NOW()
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
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('helpdesk', 'data_list', 'data', 'list', 'Daftar tiket helpdesk', 0, NOW(), NOW()),
            ('helpdesk', 'tiket_export', 'tiket', 'export', 'Ekspor daftar tiket', 0, NOW(), NOW()),
            ('helpdesk-vendor', 'data_list', 'data', 'list', 'Daftar tiket milik penyedia', 0, NOW(), NOW()),
            ('helpdesk-vendor', 'tiket_export', 'tiket', 'export', 'Ekspor tiket milik penyedia', 0, NOW(), NOW()),
            ('helpdesk-edit', 'data_list', 'data', 'list', 'Membuka form tiket', 0, NOW(), NOW()),
            ('helpdesk-edit', 'tiket_get', 'tiket', 'get', 'Membaca tiket untuk diubah', 0, NOW(), NOW()),
            ('helpdesk-edit', 'tiket_insert', 'tiket', 'insert', 'Menyimpan tiket baru', 1, NOW(), NOW()),
            ('helpdesk-edit', 'tiket_update', 'tiket', 'update', 'Mengubah tiket', 1, NOW(), NOW()),
            ('helpdesk-edit', 'lampiran_upload', 'lampiran', 'upload', 'Mengunggah lampiran tiket', 1, NOW(), NOW()),
            ('helpdesk-edit', 'lampiran_delete', 'lampiran', 'delete', 'Menghapus lampiran tiket', 1, NOW(), NOW()),
            ('helpdesk-edit', 'picklist_form', 'picklist', 'form', 'Pilihan kategori, urgensi, dan pengadaan', 0, NOW(), NOW()),
            ('helpdesk-view', 'data_list', 'data', 'list', 'Membuka detail tiket', 0, NOW(), NOW()),
            ('helpdesk-view', 'tiket_get', 'tiket', 'get', 'Membaca satu tiket', 0, NOW(), NOW()),
            ('helpdesk-view', 'balasan_insert', 'balasan', 'insert', 'Mengirim balasan tiket', 1, NOW(), NOW()),
            ('helpdesk-view', 'status_update', 'status', 'update', 'Mengubah status tiket', 1, NOW(), NOW()),
            ('helpdesk-view', 'lampiran_upload', 'lampiran', 'upload', 'Mengunggah lampiran balasan', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT g.group_id, m.module_id, NOW(), NOW()
        FROM (VALUES ('developer'), ('admin-sistem'), ('tim-pengadaan'), ('admin-master-data')) AS g(group_id)
        CROSS JOIN (VALUES ('helpdesk'), ('helpdesk-view')) AS m(module_id)
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = g.group_id)
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM (VALUES ('developer'), ('admin-sistem'), ('tim-pengadaan'), ('admin-master-data')) AS g(group_id)
        JOIN %1$I.fw_actions a ON a.module_id IN ('helpdesk', 'helpdesk-view')
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = g.group_id)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT g.group_id, m.module_id, NOW(), NOW()
        FROM (VALUES ('developer'), ('vendor')) AS g(group_id)
        CROSS JOIN (VALUES ('helpdesk-vendor'), ('helpdesk-edit'), ('helpdesk-view')) AS m(module_id)
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = g.group_id)
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM (VALUES ('developer'), ('vendor')) AS g(group_id)
        JOIN %1$I.fw_actions a ON a.module_id IN ('helpdesk-vendor', 'helpdesk-edit', 'helpdesk-view')
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = g.group_id)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- Developer juga mengelola daftar internal (sudah di blok pengadaan) dan form penyedia.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'developer', m.module_id, NOW(), NOW()
        FROM (VALUES ('helpdesk'), ('helpdesk-vendor'), ('helpdesk-edit'), ('helpdesk-view')) AS m(module_id)
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id IN ('helpdesk', 'helpdesk-vendor', 'helpdesk-edit', 'helpdesk-view')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);
END $$;
