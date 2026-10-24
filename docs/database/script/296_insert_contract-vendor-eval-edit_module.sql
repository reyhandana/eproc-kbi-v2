-- =============================================================================
-- 296 — Registrasi modul contract-vendor-eval-edit (form skor berbobot) + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : contract-vendor-eval-edit
-- module    : ContractVendorEvalEdit
-- onmenu=0, onview=panel — dibuka dari daftar contract-vendor-eval
-- lewat useContractVendorEvalEdit.
--
-- Action (service sama dengan modul contract-vendor-eval):
--   data_list, criterion_list, review_get, review_upsert
-- Ajukan, tinjau, setujui, kunci, dan rekap tetap di modul daftar.
--
-- Assign (hanya bila grup ada):
--   developer, penilai-vendor, tim-pengadaan → semua action
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/296_insert_contract-vendor-eval-edit_module.sql
-- Setelah sukses: restart API bila perlu, login ulang agar izin boot terbarui.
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
            'contract-vendor-eval-edit',
            'ContractVendorEvalEdit',
            'Penilaian Kinerja',
            'Isi skor indikator berbobot. Nilai final dikunci dari daftar dan tidak menonaktifkan penyedia.',
            '012;Contract Management;ti ti-star/',
            'pi pi-star',
            1,
            0,
            'panel',
            26,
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
            ('contract-vendor-eval-edit', 'data_list', 'data', 'list', 'Akses form skor penilaian', 0, NOW(), NOW()),
            ('contract-vendor-eval-edit', 'criterion_list', 'criterion', 'list', 'Indikator dan bobot pada form', 0, NOW(), NOW()),
            ('contract-vendor-eval-edit', 'review_get', 'review', 'get', 'Satu penilaian untuk form skor', 0, NOW(), NOW()),
            ('contract-vendor-eval-edit', 'review_upsert', 'review', 'upsert', 'Simpan draf atau revisi penilaian final', 1, NOW(), NOW())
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
    FOREACH v_gid IN ARRAY ARRAY['developer', 'penilai-vendor', 'tim-pengadaan']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'contract-vendor-eval-edit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    -- ── developer + penilai + tim pengadaan: semua action ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'penilai-vendor', 'tim-pengadaan']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract-vendor-eval-edit'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '296: modul contract-vendor-eval-edit dicatat di schema % (grup yang belum ada dilewati).', v_schema;
END $$;
