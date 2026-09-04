-- =============================================================================
-- 031 — Registrasi modul eproc-master-data + RBAC (Plan 03 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- module_id : eproc-master-data
-- module    : EprocMasterData
--
-- Assign: developer (semua action) + admin-master-data + admin-sistem
-- Prasyarat: 029 (grup bisnis) + 030 (tabel domain, opsional untuk registrasi fw_*)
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
            'eproc-master-data',
            'EprocMasterData',
            'Master Data Pengadaan',
            'Kelola metode, tahap, pemetaan, jenis pengadaan, KBLI, profil evaluasi, dan katalog formula/tipe ronde.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-database',
            1,
            1,
            'tabpanel',
            10,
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
            ('eproc-master-data', 'data_list', 'data', 'list', 'Akses modul master data pengadaan', 0, NOW(), NOW()),
            ('eproc-master-data', 'metode_list', 'metode', 'list', 'Daftar metode pengadaan', 0, NOW(), NOW()),
            ('eproc-master-data', 'metode_insert', 'metode', 'insert', 'Tambah metode pengadaan', 1, NOW(), NOW()),
            ('eproc-master-data', 'metode_update', 'metode', 'update', 'Ubah metode pengadaan', 1, NOW(), NOW()),
            ('eproc-master-data', 'metode_delete', 'metode', 'delete', 'Hapus metode pengadaan', 1, NOW(), NOW()),
            ('eproc-master-data', 'tahap_list', 'tahap', 'list', 'Daftar tahap katalog', 0, NOW(), NOW()),
            ('eproc-master-data', 'tahap_insert', 'tahap', 'insert', 'Tambah tahap', 1, NOW(), NOW()),
            ('eproc-master-data', 'tahap_update', 'tahap', 'update', 'Ubah tahap', 1, NOW(), NOW()),
            ('eproc-master-data', 'tahap_delete', 'tahap', 'delete', 'Hapus tahap', 1, NOW(), NOW()),
            ('eproc-master-data', 'metode_tahap_list', 'metode_tahap', 'list', 'Pemetaan tahap per metode', 0, NOW(), NOW()),
            ('eproc-master-data', 'metode_tahap_insert', 'metode_tahap', 'insert', 'Tambah pemetaan metode–tahap', 1, NOW(), NOW()),
            ('eproc-master-data', 'metode_tahap_update', 'metode_tahap', 'update', 'Ubah pemetaan metode–tahap', 1, NOW(), NOW()),
            ('eproc-master-data', 'metode_tahap_delete', 'metode_tahap', 'delete', 'Hapus pemetaan metode–tahap', 1, NOW(), NOW()),
            ('eproc-master-data', 'jenis_pengadaan_list', 'jenis_pengadaan', 'list', 'Daftar jenis pengadaan', 0, NOW(), NOW()),
            ('eproc-master-data', 'jenis_pengadaan_insert', 'jenis_pengadaan', 'insert', 'Tambah jenis pengadaan', 1, NOW(), NOW()),
            ('eproc-master-data', 'jenis_pengadaan_update', 'jenis_pengadaan', 'update', 'Ubah jenis pengadaan', 1, NOW(), NOW()),
            ('eproc-master-data', 'jenis_pengadaan_delete', 'jenis_pengadaan', 'delete', 'Hapus jenis pengadaan', 1, NOW(), NOW()),
            ('eproc-master-data', 'kbli_list', 'kbli', 'list', 'Daftar KBLI', 0, NOW(), NOW()),
            ('eproc-master-data', 'kbli_insert', 'kbli', 'insert', 'Tambah KBLI', 1, NOW(), NOW()),
            ('eproc-master-data', 'kbli_update', 'kbli', 'update', 'Ubah KBLI', 1, NOW(), NOW()),
            ('eproc-master-data', 'kbli_delete', 'kbli', 'delete', 'Hapus KBLI', 1, NOW(), NOW()),
            ('eproc-master-data', 'kriteria_evaluasi_list', 'kriteria_evaluasi', 'list', 'Daftar kriteria evaluasi per tahap', 0, NOW(), NOW()),
            ('eproc-master-data', 'kriteria_evaluasi_insert', 'kriteria_evaluasi', 'insert', 'Tambah kriteria evaluasi', 1, NOW(), NOW()),
            ('eproc-master-data', 'kriteria_evaluasi_update', 'kriteria_evaluasi', 'update', 'Ubah kriteria evaluasi', 1, NOW(), NOW()),
            ('eproc-master-data', 'kriteria_evaluasi_delete', 'kriteria_evaluasi', 'delete', 'Hapus kriteria evaluasi', 1, NOW(), NOW()),
            ('eproc-master-data', 'dokumen_metode_list', 'dokumen_metode', 'list', 'Daftar dokumen per metode', 0, NOW(), NOW()),
            ('eproc-master-data', 'dokumen_metode_insert', 'dokumen_metode', 'insert', 'Tambah dokumen metode', 1, NOW(), NOW()),
            ('eproc-master-data', 'dokumen_metode_update', 'dokumen_metode', 'update', 'Ubah dokumen metode', 1, NOW(), NOW()),
            ('eproc-master-data', 'dokumen_metode_delete', 'dokumen_metode', 'delete', 'Hapus dokumen metode', 1, NOW(), NOW()),
            ('eproc-master-data', 'evaluasi_formula_list', 'evaluasi_formula', 'list', 'Katalog formula evaluasi (read-only)', 0, NOW(), NOW()),
            ('eproc-master-data', 'evaluasi_metode_list', 'evaluasi_metode', 'list', 'Daftar profil metode evaluasi', 0, NOW(), NOW()),
            ('eproc-master-data', 'evaluasi_metode_insert', 'evaluasi_metode', 'insert', 'Tambah profil metode evaluasi', 1, NOW(), NOW()),
            ('eproc-master-data', 'evaluasi_metode_update', 'evaluasi_metode', 'update', 'Ubah profil metode evaluasi', 1, NOW(), NOW()),
            ('eproc-master-data', 'evaluasi_metode_delete', 'evaluasi_metode', 'delete', 'Hapus profil metode evaluasi', 1, NOW(), NOW()),
            ('eproc-master-data', 'evaluasi_metode_komponen_list', 'evaluasi_metode_komponen', 'list', 'Daftar komponen profil evaluasi', 0, NOW(), NOW()),
            ('eproc-master-data', 'evaluasi_metode_komponen_insert', 'evaluasi_metode_komponen', 'insert', 'Tambah komponen profil evaluasi', 1, NOW(), NOW()),
            ('eproc-master-data', 'evaluasi_metode_komponen_update', 'evaluasi_metode_komponen', 'update', 'Ubah komponen profil evaluasi', 1, NOW(), NOW()),
            ('eproc-master-data', 'evaluasi_metode_komponen_delete', 'evaluasi_metode_komponen', 'delete', 'Hapus komponen profil evaluasi', 1, NOW(), NOW()),
            ('eproc-master-data', 'evaluasi_metode_set_default', 'evaluasi_metode', 'set_default', 'Tetapkan default profil pada metode atau jenis pengadaan', 1, NOW(), NOW()),
            ('eproc-master-data', 'bidding_tipe_ronde_list', 'bidding_tipe_ronde', 'list', 'Katalog tipe ronde e-Bidding', 0, NOW(), NOW())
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

    -- ── fw_group_has_modules + fw_group_has_actions — developer, admin-master-data, admin-sistem ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-master-data', 'admin-sistem']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'eproc-master-data', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'eproc-master-data'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE 'Modul eproc-master-data terdaftar di schema %.', v_schema;
END $$;
