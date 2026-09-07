-- =============================================================================
-- 043 — Registrasi modul eproc-paket + RBAC inti (Plan 09 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- module_id : eproc-paket
-- module    : EprocPaket
--
-- Action IDs inti:
--   data_list, paket_list, paket_get, paket_insert, paket_publish,
--   paket_ubah_evaluasi_metode,
--   paket_usulan_picklist, paket_evaluasi_metode_picklist,
--   paket_dokumen_list, paket_dokumen_insert, paket_dokumen_delete
--
-- Stage actions granular → skrip 044
--
-- Assign:
--   developer      → semua action modul (inti + stage setelah 044)
--   tim-pengadaan  → semua action inti
--   executive      → data_list, paket_list, paket_get, paket_dokumen_list
--   pemeriksa-bast → data_list + modul (stage BAST di 044)
--
-- Prasyarat: 029 (grup bisnis) + 042 (tabel domain, opsional untuk registrasi fw_*)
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
            'eproc-paket',
            'EprocPaket',
            'Paket & Tahap Pengadaan',
            'Pembentukan paket dari usulan disetujui, dokumen TOR/HPS, dan orkestrasi tahap (Stage Engine).',
            '010;E-Procurement;ti ti-building/',
            'ti ti-package',
            1,
            1,
            'tabpanel',
            14,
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

    -- ── fw_actions (inti) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('eproc-paket', 'data_list', 'data', 'list', 'Akses modul paket pengadaan', 0, NOW(), NOW()),
            ('eproc-paket', 'paket_list', 'paket', 'list', 'Daftar paket (filter status)', 0, NOW(), NOW()),
            ('eproc-paket', 'paket_get', 'paket', 'get', 'Detail paket + tahap + dokumen', 0, NOW(), NOW()),
            ('eproc-paket', 'paket_insert', 'paket', 'insert', 'Bentuk paket dari usulan disetujui + materialisasi tahap', 1, NOW(), NOW()),
            ('eproc-paket', 'paket_publish', 'paket', 'publish', 'Terbitkan paket', 1, NOW(), NOW()),
            ('eproc-paket', 'paket_ubah_evaluasi_metode', 'paket', 'ubah_evaluasi_metode', 'Ubah profil metode evaluasi sebelum evaluasi berjalan', 1, NOW(), NOW()),
            ('eproc-paket', 'paket_usulan_picklist', 'paket', 'usulan_picklist', 'Picklist usulan disetujui tanpa paket', 0, NOW(), NOW()),
            ('eproc-paket', 'paket_evaluasi_metode_picklist', 'paket', 'evaluasi_metode_picklist', 'Picklist profil metode evaluasi', 0, NOW(), NOW()),
            ('eproc-paket', 'paket_dokumen_list', 'paket_dokumen', 'list', 'Daftar dokumen paket', 0, NOW(), NOW()),
            ('eproc-paket', 'paket_dokumen_insert', 'paket_dokumen', 'insert', 'Unggah dokumen paket (HPS rahasia)', 1, NOW(), NOW()),
            ('eproc-paket', 'paket_dokumen_delete', 'paket_dokumen', 'delete', 'Hapus dokumen paket', 1, NOW(), NOW())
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

    -- ── fw_group_has_modules ──
    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'tim-pengadaan',
        'executive',
        'pemeriksa-bast'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'eproc-paket', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    -- ── developer: semua action modul (termasuk stage setelah 044 dijalankan ulang / ulang skrip ini setelah 044) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-paket'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── tim-pengadaan: semua action inti ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'tim-pengadaan', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-paket'
          AND a.action_id IN (
              'data_list', 'paket_list', 'paket_get', 'paket_insert', 'paket_publish',
              'paket_ubah_evaluasi_metode',
              'paket_usulan_picklist', 'paket_evaluasi_metode_picklist',
              'paket_dokumen_list', 'paket_dokumen_insert', 'paket_dokumen_delete'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── executive + pemeriksa-bast: baca ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v.group_id, 'eproc-paket', v.action_id, NOW(), NOW()
        FROM (
            VALUES
                ('executive', 'data_list'),
                ('executive', 'paket_list'),
                ('executive', 'paket_get'),
                ('executive', 'paket_dokumen_list'),
                ('pemeriksa-bast', 'data_list'),
                ('pemeriksa-bast', 'paket_list'),
                ('pemeriksa-bast', 'paket_get'),
                ('pemeriksa-bast', 'paket_dokumen_list')
        ) AS v(group_id, action_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups g WHERE g.group_id = v.group_id)
          AND EXISTS (
              SELECT 1 FROM %I.fw_actions a
              WHERE a.module_id = 'eproc-paket' AND a.action_id = v.action_id
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul eproc-paket (action inti) terdaftar di schema %.', v_schema;
END $$;
