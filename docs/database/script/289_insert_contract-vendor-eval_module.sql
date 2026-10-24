-- =============================================================================
-- 289 — Registrasi modul contract-vendor-eval (penilaian kinerja penyedia)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : contract-vendor-eval
-- module    : ContractVendorEval
--
-- Action:
--   data_list, criterion_list, review_list, review_upsert, review_submit,
--   review_approve, review_finalize, vendor_score_summary
--
-- Assign (hanya bila grup ada):
--   developer        → semua action
--   penilai-vendor   → semua action
--   tim-pengadaan    → semua action (baca dan kelola)
--   contract-owner   → baca
--   executive        → baca
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/289_insert_contract-vendor-eval_module.sql
-- Setelah sukses: login ulang agar izin boot terbarui.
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

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'contract-vendor-eval',
            'ContractVendorEval',
            'Evaluasi Kinerja Vendor',
            'Penilaian kinerja penyedia per kontrak. Nilai final dikunci dan tidak menonaktifkan penyedia.',
            '012;Contract Management;ti ti-star/',
            'ti ti-star',
            1,
            1,
            'tabpanel',
            25,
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

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('contract-vendor-eval', 'data_list', 'data', 'list', 'Akses modul penilaian kinerja', 0, NOW(), NOW()),
            ('contract-vendor-eval', 'criterion_list', 'criterion', 'list', 'Daftar indikator dan bobot', 0, NOW(), NOW()),
            ('contract-vendor-eval', 'review_list', 'review', 'list', 'Daftar penilaian kinerja', 0, NOW(), NOW()),
            ('contract-vendor-eval', 'review_upsert', 'review', 'upsert', 'Simpan draf atau revisi penilaian final', 1, NOW(), NOW()),
            ('contract-vendor-eval', 'review_submit', 'review', 'submit', 'Ajukan penilaian', 1, NOW(), NOW()),
            ('contract-vendor-eval', 'review_approve', 'review', 'approve', 'Tinjau atau setujui penilaian', 1, NOW(), NOW()),
            ('contract-vendor-eval', 'review_finalize', 'review', 'finalize', 'Kunci penilaian final', 1, NOW(), NOW()),
            ('contract-vendor-eval', 'vendor_score_summary', 'vendor', 'score_summary', 'Rekap nilai penyedia lintas kontrak', 0, NOW(), NOW())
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

    FOREACH v_gid IN ARRAY ARRAY[
        'developer',
        'penilai-vendor',
        'tim-pengadaan',
        'contract-owner',
        'executive'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'contract-vendor-eval', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    FOREACH v_gid IN ARRAY ARRAY['developer', 'penilai-vendor', 'tim-pengadaan']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract-vendor-eval'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    FOREACH v_gid IN ARRAY ARRAY['contract-owner', 'executive']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract-vendor-eval'
              AND a.action_id IN ('data_list', 'criterion_list', 'review_list', 'vendor_score_summary')
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '289: modul contract-vendor-eval dicatat di schema % (grup yang belum ada dilewati).', v_schema;
END $$;
