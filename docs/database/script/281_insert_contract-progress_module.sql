-- =============================================================================
-- 281 — Registrasi modul contract-progress (milestone, laporan, verifikasi)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : contract-progress
-- module    : ContractProgress
--
-- Action:
--   data_list, milestone_list, milestone_upsert, milestone_reorder_weights,
--   progress_list, progress_submit, progress_verify
--
-- Assign (hanya bila grup ada):
--   developer        → semua action
--   tim-pengadaan    → milestone + ajukan laporan (bukan verifikasi)
--   contract-owner   → milestone + ajukan laporan pada kontrak PIC
--   pengawas-teknis  → baca + progress_verify
--   vendor           → baca + progress_submit (own-data di service)
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/281_insert_contract-progress_module.sql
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
            'contract-progress',
            'ContractProgress',
            'Monitoring Progres',
            'Milestone, laporan progres, dan verifikasi pekerjaan kontrak.',
            '012;Contract Management;ti ti-chart-line/',
            'ti ti-chart-line',
            1,
            1,
            'tabpanel',
            22,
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
            ('contract-progress', 'data_list', 'data', 'list', 'Akses modul monitoring progres', 0, NOW(), NOW()),
            ('contract-progress', 'milestone_list', 'milestone', 'list', 'Daftar milestone', 0, NOW(), NOW()),
            ('contract-progress', 'milestone_upsert', 'milestone', 'upsert', 'Tambah atau ubah milestone', 1, NOW(), NOW()),
            ('contract-progress', 'milestone_reorder_weights', 'milestone', 'reorder_weights', 'Simpan susunan bobot milestone', 1, NOW(), NOW()),
            ('contract-progress', 'progress_list', 'progress', 'list', 'Daftar laporan progres', 0, NOW(), NOW()),
            ('contract-progress', 'progress_submit', 'progress', 'submit', 'Ajukan laporan progres', 1, NOW(), NOW()),
            ('contract-progress', 'progress_verify', 'progress', 'verify', 'Verifikasi laporan progres', 1, NOW(), NOW())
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
        'contract-owner',
        'pengawas-teknis',
        'vendor'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'contract-progress', NOW(), NOW()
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
        WHERE a.module_id = 'contract-progress'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── tim-pengadaan + contract-owner: milestone dan ajukan, bukan verifikasi ──
    FOREACH v_gid IN ARRAY ARRAY['tim-pengadaan', 'contract-owner']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract-progress'
              AND a.action_id IN (
                  'data_list', 'milestone_list', 'milestone_upsert', 'milestone_reorder_weights',
                  'progress_list', 'progress_submit'
              )
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    -- ── pengawas-teknis: baca + verifikasi ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'pengawas-teknis', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-progress'
          AND a.action_id IN ('data_list', 'milestone_list', 'progress_list', 'progress_verify')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'pengawas-teknis')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── vendor: baca + ajukan milik sendiri (filter di service) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-progress'
          AND a.action_id IN ('data_list', 'milestone_list', 'progress_list', 'progress_submit')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE '281: modul contract-progress dicatat di schema % (grup yang belum ada dilewati).', v_schema;
END $$;
