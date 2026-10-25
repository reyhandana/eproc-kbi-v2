-- =============================================================================
-- 332 — Modul berita, berita-entry, berita-view + nonaktifkan fw-berita
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Prasyarat: 331 (tabel berita)
-- Pengelola : developer, admin-sistem, tim-pengadaan
-- Pembaca   : grup internal dan vendor (daftar + baca)
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/332_insert_berita_modules.sql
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
            ('berita', 'Berita', 'Berita & Pengumuman', 'Kelola berita dan pengumuman, termasuk sasaran pembacanya.', '012;Komunikasi;ti ti-file-text/', 'ti ti-file-text', 1, 1, 'tabpanel', 20, NOW(), NOW()),
            ('berita-entry', 'BeritaEntry', 'Tulis berita', 'Form menulis berita atau pengumuman.', '012;Komunikasi;ti ti-file-text/', 'ti ti-pencil', 1, 0, 'panel', 21, NOW(), NOW()),
            ('berita-view', 'BeritaView', 'Baca berita', 'Halaman baca satu berita atau pengumuman.', '012;Komunikasi;ti ti-file-text/', 'ti ti-eye', 1, 0, 'panel', 22, NOW(), NOW())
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
            ('berita', 'data_list', 'data', 'list', 'Daftar berita', 0, NOW(), NOW()),
            ('berita', 'berita_delete', 'berita', 'delete', 'Hapus berita', 1, NOW(), NOW()),
            ('berita', 'kategori_list', 'kategori', 'list', 'Daftar kategori berita', 0, NOW(), NOW()),
            ('berita', 'kategori_save', 'kategori', 'save', 'Simpan kategori berita', 1, NOW(), NOW()),
            ('berita', 'kategori_delete', 'kategori', 'delete', 'Hapus kategori berita', 1, NOW(), NOW()),
            ('berita-entry', 'data_list', 'data', 'list', 'Membuka form berita', 0, NOW(), NOW()),
            ('berita-entry', 'berita_get', 'berita', 'get', 'Membaca berita untuk diubah', 0, NOW(), NOW()),
            ('berita-entry', 'berita_insert', 'berita', 'insert', 'Menyimpan berita baru', 1, NOW(), NOW()),
            ('berita-entry', 'berita_update', 'berita', 'update', 'Mengubah berita', 1, NOW(), NOW()),
            ('berita-entry', 'berita_sampul_upload', 'berita', 'sampul_upload', 'Mengunggah sampul', 1, NOW(), NOW()),
            ('berita-entry', 'picklist_form', 'picklist', 'form', 'Pilihan kategori, unit, dan pengadaan', 0, NOW(), NOW()),
            ('berita-view', 'data_list', 'data', 'list', 'Membuka halaman baca', 0, NOW(), NOW()),
            ('berita-view', 'berita_get', 'berita', 'get', 'Membaca satu berita', 0, NOW(), NOW()),
            ('berita-view', 'berita_terbitkan', 'berita', 'terbitkan', 'Menerbitkan berita', 1, NOW(), NOW()),
            ('berita-view', 'berita_arsip', 'berita', 'arsip', 'Mengarsipkan berita', 1, NOW(), NOW())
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
        FROM (VALUES ('developer'), ('admin-sistem'), ('tim-pengadaan')) AS g(group_id)
        CROSS JOIN (VALUES ('berita'), ('berita-entry'), ('berita-view')) AS m(module_id)
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = g.group_id)
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM (VALUES ('developer'), ('admin-sistem'), ('tim-pengadaan')) AS g(group_id)
        JOIN %1$I.fw_actions a ON a.module_id IN ('berita', 'berita-entry', 'berita-view')
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = g.group_id)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT g.group_id, m.module_id, NOW(), NOW()
        FROM (VALUES
            ('unit-pemohon'), ('approver'), ('keu'), ('kepatuhan'), ('tim-pemeriksa'),
            ('legal'), ('pemeriksa-bast'), ('executive'), ('vendor'), ('admin-master-data')
        ) AS g(group_id)
        CROSS JOIN (VALUES ('berita'), ('berita-view')) AS m(module_id)
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = g.group_id)
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM (VALUES
            ('unit-pemohon'), ('approver'), ('keu'), ('kepatuhan'), ('tim-pemeriksa'),
            ('legal'), ('pemeriksa-bast'), ('executive'), ('vendor'), ('admin-master-data')
        ) AS g(group_id)
        JOIN %1$I.fw_actions a ON (
            (a.module_id = 'berita' AND a.action_id = 'data_list')
            OR (a.module_id = 'berita-view' AND a.action_id IN ('data_list', 'berita_get'))
        )
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = g.group_id)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %I.fw_modules
        SET active = 0, onmenu = 0, updated_at = NOW()
        WHERE module_id = 'fw-berita'
    $sql$, v_schema);
END $$;
