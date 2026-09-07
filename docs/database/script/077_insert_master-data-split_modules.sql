-- =============================================================================
-- 077 — Registrasi 6 modul master-data split + nonaktifkan monolit master-data
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Modul baru:
--   master-data-metode, master-data-tahap, master-data-pemetaan,
--   master-data-jenis-pengadaan, master-data-kbli, master-data-profil-evaluasi
--
-- Prasyarat: 029 (grup bisnis) + 031 (monolit master-data, opsional untuk UPDATE)
-- Disarankan jalankan setelah 076 (rename md_*) bila tabel sudah di-rename.
-- Assign: developer + admin-master-data + admin-sistem (semua action tiap modul)
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING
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
    v_mid text;
    v_modules text[] := ARRAY[
        'master-data-metode',
        'master-data-tahap',
        'master-data-pemetaan',
        'master-data-jenis-pengadaan',
        'master-data-kbli',
        'master-data-profil-evaluasi'
    ];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    -- ── fw_modules — 6 modul di menu top-level Master Data ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES
            (
                'master-data-metode',
                'MasterDataMetode',
                'Metode',
                'Kelola metode pengadaan dan dokumen per metode.',
                'Master Data',
                'ti ti-sitemap',
                1, 1, 'tabpanel', 120, NULL, NOW(), NOW()
            ),
            (
                'master-data-tahap',
                'MasterDataTahap',
                'Tahap',
                'Kelola tahap katalog dan kriteria evaluasi per tahap.',
                'Master Data',
                'ti ti-list',
                1, 1, 'tabpanel', 121, NULL, NOW(), NOW()
            ),
            (
                'master-data-pemetaan',
                'MasterDataPemetaan',
                'Pemetaan',
                'Kelola pemetaan tahap per metode pengadaan.',
                'Master Data',
                'ti ti-link',
                1, 1, 'tabpanel', 122, NULL, NOW(), NOW()
            ),
            (
                'master-data-jenis-pengadaan',
                'MasterDataJenisPengadaan',
                'Jenis Pengadaan',
                'Kelola jenis pengadaan dan default profil evaluasi.',
                'Master Data',
                'ti ti-tags',
                1, 1, 'tabpanel', 123, NULL, NOW(), NOW()
            ),
            (
                'master-data-kbli',
                'MasterDataKbli',
                'KBLI',
                'Kelola katalog KBLI (hierarki induk opsional).',
                'Master Data',
                'ti ti-th-large',
                1, 1, 'tabpanel', 124, NULL, NOW(), NOW()
            ),
            (
                'master-data-profil-evaluasi',
                'MasterDataProfilEvaluasi',
                'Profil Evaluasi',
                'Kelola profil metode evaluasi, komponen, formula, dan tipe ronde e-Bidding.',
                'Master Data',
                'ti ti-percentage',
                1, 1, 'tabpanel', 125, NULL, NOW(), NOW()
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

    -- ── fw_actions — port dari 031, per module_id + picklist lokal ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            -- master-data-metode
            ('master-data-metode', 'data_list', 'data', 'list', 'Akses modul metode pengadaan', 0, NOW(), NOW()),
            ('master-data-metode', 'metode_list', 'metode', 'list', 'Daftar metode pengadaan', 0, NOW(), NOW()),
            ('master-data-metode', 'metode_insert', 'metode', 'insert', 'Tambah metode pengadaan', 1, NOW(), NOW()),
            ('master-data-metode', 'metode_update', 'metode', 'update', 'Ubah metode pengadaan', 1, NOW(), NOW()),
            ('master-data-metode', 'metode_delete', 'metode', 'delete', 'Hapus metode pengadaan', 1, NOW(), NOW()),
            ('master-data-metode', 'dokumen_metode_list', 'dokumen_metode', 'list', 'Daftar dokumen per metode', 0, NOW(), NOW()),
            ('master-data-metode', 'dokumen_metode_insert', 'dokumen_metode', 'insert', 'Tambah dokumen metode', 1, NOW(), NOW()),
            ('master-data-metode', 'dokumen_metode_update', 'dokumen_metode', 'update', 'Ubah dokumen metode', 1, NOW(), NOW()),
            ('master-data-metode', 'dokumen_metode_delete', 'dokumen_metode', 'delete', 'Hapus dokumen metode', 1, NOW(), NOW()),
            ('master-data-metode', 'picklist_evaluasi_metode', 'picklist', 'evaluasi_metode', 'Picklist profil evaluasi untuk default metode', 0, NOW(), NOW()),

            -- master-data-tahap
            ('master-data-tahap', 'data_list', 'data', 'list', 'Akses modul tahap katalog', 0, NOW(), NOW()),
            ('master-data-tahap', 'tahap_list', 'tahap', 'list', 'Daftar tahap katalog', 0, NOW(), NOW()),
            ('master-data-tahap', 'tahap_insert', 'tahap', 'insert', 'Tambah tahap', 1, NOW(), NOW()),
            ('master-data-tahap', 'tahap_update', 'tahap', 'update', 'Ubah tahap', 1, NOW(), NOW()),
            ('master-data-tahap', 'tahap_delete', 'tahap', 'delete', 'Hapus tahap', 1, NOW(), NOW()),
            ('master-data-tahap', 'kriteria_evaluasi_list', 'kriteria_evaluasi', 'list', 'Daftar kriteria evaluasi per tahap', 0, NOW(), NOW()),
            ('master-data-tahap', 'kriteria_evaluasi_insert', 'kriteria_evaluasi', 'insert', 'Tambah kriteria evaluasi', 1, NOW(), NOW()),
            ('master-data-tahap', 'kriteria_evaluasi_update', 'kriteria_evaluasi', 'update', 'Ubah kriteria evaluasi', 1, NOW(), NOW()),
            ('master-data-tahap', 'kriteria_evaluasi_delete', 'kriteria_evaluasi', 'delete', 'Hapus kriteria evaluasi', 1, NOW(), NOW()),

            -- master-data-pemetaan
            ('master-data-pemetaan', 'data_list', 'data', 'list', 'Akses modul pemetaan metode–tahap', 0, NOW(), NOW()),
            ('master-data-pemetaan', 'metode_tahap_list', 'metode_tahap', 'list', 'Pemetaan tahap per metode', 0, NOW(), NOW()),
            ('master-data-pemetaan', 'metode_tahap_insert', 'metode_tahap', 'insert', 'Tambah pemetaan metode–tahap', 1, NOW(), NOW()),
            ('master-data-pemetaan', 'metode_tahap_update', 'metode_tahap', 'update', 'Ubah pemetaan metode–tahap', 1, NOW(), NOW()),
            ('master-data-pemetaan', 'metode_tahap_delete', 'metode_tahap', 'delete', 'Hapus pemetaan metode–tahap', 1, NOW(), NOW()),
            ('master-data-pemetaan', 'picklist_metode', 'picklist', 'metode', 'Picklist metode pengadaan untuk pemetaan', 0, NOW(), NOW()),
            ('master-data-pemetaan', 'picklist_tahap', 'picklist', 'tahap', 'Picklist tahap katalog untuk pemetaan', 0, NOW(), NOW()),

            -- master-data-jenis-pengadaan
            ('master-data-jenis-pengadaan', 'data_list', 'data', 'list', 'Akses modul jenis pengadaan', 0, NOW(), NOW()),
            ('master-data-jenis-pengadaan', 'jenis_pengadaan_list', 'jenis_pengadaan', 'list', 'Daftar jenis pengadaan', 0, NOW(), NOW()),
            ('master-data-jenis-pengadaan', 'jenis_pengadaan_insert', 'jenis_pengadaan', 'insert', 'Tambah jenis pengadaan', 1, NOW(), NOW()),
            ('master-data-jenis-pengadaan', 'jenis_pengadaan_update', 'jenis_pengadaan', 'update', 'Ubah jenis pengadaan', 1, NOW(), NOW()),
            ('master-data-jenis-pengadaan', 'jenis_pengadaan_delete', 'jenis_pengadaan', 'delete', 'Hapus jenis pengadaan', 1, NOW(), NOW()),
            ('master-data-jenis-pengadaan', 'picklist_evaluasi_metode', 'picklist', 'evaluasi_metode', 'Picklist profil evaluasi untuk default jenis pengadaan', 0, NOW(), NOW()),

            -- master-data-kbli
            ('master-data-kbli', 'data_list', 'data', 'list', 'Akses modul KBLI', 0, NOW(), NOW()),
            ('master-data-kbli', 'kbli_list', 'kbli', 'list', 'Daftar KBLI', 0, NOW(), NOW()),
            ('master-data-kbli', 'kbli_insert', 'kbli', 'insert', 'Tambah KBLI', 1, NOW(), NOW()),
            ('master-data-kbli', 'kbli_update', 'kbli', 'update', 'Ubah KBLI', 1, NOW(), NOW()),
            ('master-data-kbli', 'kbli_delete', 'kbli', 'delete', 'Hapus KBLI', 1, NOW(), NOW()),

            -- master-data-profil-evaluasi
            ('master-data-profil-evaluasi', 'data_list', 'data', 'list', 'Akses modul profil evaluasi', 0, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'evaluasi_metode_list', 'evaluasi_metode', 'list', 'Daftar profil metode evaluasi', 0, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'evaluasi_metode_insert', 'evaluasi_metode', 'insert', 'Tambah profil metode evaluasi', 1, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'evaluasi_metode_update', 'evaluasi_metode', 'update', 'Ubah profil metode evaluasi', 1, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'evaluasi_metode_delete', 'evaluasi_metode', 'delete', 'Hapus profil metode evaluasi', 1, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'evaluasi_metode_komponen_list', 'evaluasi_metode_komponen', 'list', 'Daftar komponen profil evaluasi', 0, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'evaluasi_metode_komponen_insert', 'evaluasi_metode_komponen', 'insert', 'Tambah komponen profil evaluasi', 1, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'evaluasi_metode_komponen_update', 'evaluasi_metode_komponen', 'update', 'Ubah komponen profil evaluasi', 1, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'evaluasi_metode_komponen_delete', 'evaluasi_metode_komponen', 'delete', 'Hapus komponen profil evaluasi', 1, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'evaluasi_formula_list', 'evaluasi_formula', 'list', 'Katalog formula evaluasi (read-only)', 0, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'evaluasi_metode_set_default', 'evaluasi_metode', 'set_default', 'Tetapkan default profil pada metode atau jenis pengadaan', 1, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'bidding_tipe_ronde_list', 'bidding_tipe_ronde', 'list', 'Katalog tipe ronde e-Bidding', 0, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'picklist_metode', 'picklist', 'metode', 'Picklist metode untuk set default profil', 0, NOW(), NOW()),
            ('master-data-profil-evaluasi', 'picklist_jenis_pengadaan', 'picklist', 'jenis_pengadaan', 'Picklist jenis pengadaan untuk set default profil', 0, NOW(), NOW())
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
        FOREACH v_mid IN ARRAY v_modules
        LOOP
            EXECUTE format(
                $sql$
                INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
                SELECT %L, %L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                ON CONFLICT (group_id, module_id) DO NOTHING
                $sql$,
                v_schema, v_gid, v_mid, v_schema, v_gid
            );

            EXECUTE format(
                $sql$
                INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %L, a.module_id, a.action_id, NOW(), NOW()
                FROM %I.fw_actions a
                WHERE a.module_id = %L
                  AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
                $sql$,
                v_schema, v_gid, v_schema, v_mid, v_schema, v_gid
            );
        END LOOP;
    END LOOP;

    -- ── Nonaktifkan monolit master-data ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET active = 0, onmenu = 0, updated_at = NOW()
        WHERE module_id = 'master-data'
        $sql$,
        v_schema
    );

    RAISE NOTICE '6 modul master-data split terdaftar; master-data dinonaktifkan di schema %.', v_schema;
END $$;
