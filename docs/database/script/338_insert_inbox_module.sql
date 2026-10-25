-- =============================================================================
-- 338 — Modul inbox (Kotak Masuk) + cabut daftar berita dari grup pembaca
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Prasyarat: 332 (modul berita), 337 (tabel berita_baca)
-- Pengelola tetap punya daftar berita. Pembaca memakai kotak masuk + halaman baca.
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/338_insert_inbox_module.sql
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
        ) VALUES (
            'inbox',
            'Inbox',
            'Kotak Masuk',
            'Berita dan pengumuman untuk Anda, baik yang publik maupun yang ditujukan kepada Anda.',
            '012;Komunikasi;ti ti-file-text/',
            'ti ti-inbox',
            1, 1, 'tabpanel', 19, NOW(), NOW()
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
            ('inbox', 'data_list', 'data', 'list', 'Daftar kotak masuk', 0, NOW(), NOW()),
            ('inbox', 'inbox_baca', 'inbox', 'baca', 'Tandai satu berita sudah dibaca', 0, NOW(), NOW()),
            ('inbox', 'inbox_baca_semua', 'inbox', 'baca_semua', 'Tandai saringan sudah dibaca', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT g.group_id, 'inbox', NOW(), NOW()
        FROM (VALUES
            ('developer'), ('admin-sistem'), ('tim-pengadaan'),
            ('unit-pemohon'), ('approver'), ('keu'), ('kepatuhan'), ('tim-pemeriksa'),
            ('legal'), ('pemeriksa-bast'), ('executive'), ('vendor'), ('admin-master-data')
        ) AS g(group_id)
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = g.group_id)
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM (VALUES
            ('developer'), ('admin-sistem'), ('tim-pengadaan'),
            ('unit-pemohon'), ('approver'), ('keu'), ('kepatuhan'), ('tim-pemeriksa'),
            ('legal'), ('pemeriksa-bast'), ('executive'), ('vendor'), ('admin-master-data')
        ) AS g(group_id)
        JOIN %1$I.fw_actions a ON a.module_id = 'inbox'
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = g.group_id)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        DELETE FROM %1$I.fw_group_has_actions
        WHERE module_id = 'berita'
          AND group_id IN (
            'unit-pemohon', 'approver', 'keu', 'kepatuhan', 'tim-pemeriksa',
            'legal', 'pemeriksa-bast', 'executive', 'vendor', 'admin-master-data'
          )
    $sql$, v_schema);

    EXECUTE format($sql$
        DELETE FROM %1$I.fw_group_has_modules
        WHERE module_id = 'berita'
          AND group_id IN (
            'unit-pemohon', 'approver', 'keu', 'kepatuhan', 'tim-pemeriksa',
            'legal', 'pemeriksa-bast', 'executive', 'vendor', 'admin-master-data'
          )
    $sql$, v_schema);
END $$;
