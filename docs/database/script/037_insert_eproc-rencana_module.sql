-- =============================================================================
-- 037 — Registrasi modul eproc-rencana + RBAC (Plan 06 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- module_id : eproc-rencana
-- module    : EprocRencana
--
-- Action IDs:
--   data_list, rencana_list, rencana_get, rencana_insert, rencana_update,
--   rencana_item_list, rencana_item_insert, rencana_item_update, rencana_item_delete,
--   rencana_submit, rencana_import
--
-- Assign per action (WHERE EXISTS pada setiap group):
--   developer     → semua action
--   unit-pemohon  → data_list, list, get, insert, update, item_*, submit, import
--   approver      → data_list, rencana_list, rencana_get, rencana_item_list
--                  (keputusan approve lewat approval engine shared)
--
-- Prasyarat: 029 (grup bisnis) + 036 (tabel domain, opsional untuk registrasi fw_*)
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
            'eproc-rencana',
            'EprocRencana',
            'Rencana Anggaran',
            'Susun rencana anggaran (RUP/RKAT/RKAP): header tahun/unit, item pagu/saldo, submit approval RUP.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-report-analytics',
            1,
            1,
            'tabpanel',
            12,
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
            ('eproc-rencana', 'data_list', 'data', 'list', 'Akses modul rencana anggaran', 0, NOW(), NOW()),
            ('eproc-rencana', 'rencana_list', 'rencana', 'list', 'Daftar rencana (filter tahun/unit)', 0, NOW(), NOW()),
            ('eproc-rencana', 'rencana_get', 'rencana', 'get', 'Detail rencana + item', 0, NOW(), NOW()),
            ('eproc-rencana', 'rencana_insert', 'rencana', 'insert', 'Buat header rencana draft', 1, NOW(), NOW()),
            ('eproc-rencana', 'rencana_update', 'rencana', 'update', 'Ubah header rencana', 1, NOW(), NOW()),
            ('eproc-rencana', 'rencana_item_list', 'rencana_item', 'list', 'Daftar item pagu rencana', 0, NOW(), NOW()),
            ('eproc-rencana', 'rencana_item_insert', 'rencana_item', 'insert', 'Tambah item pagu', 1, NOW(), NOW()),
            ('eproc-rencana', 'rencana_item_update', 'rencana_item', 'update', 'Ubah item pagu', 1, NOW(), NOW()),
            ('eproc-rencana', 'rencana_item_delete', 'rencana_item', 'delete', 'Hapus item pagu', 1, NOW(), NOW()),
            ('eproc-rencana', 'rencana_submit', 'rencana', 'submit', 'Submit rencana (RUP→approval / lain→aktif)', 1, NOW(), NOW()),
            ('eproc-rencana', 'rencana_import', 'rencana', 'import', 'Impor E-RKAP (stub Fase 2)', 0, NOW(), NOW())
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
        'unit-pemohon',
        'approver'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'eproc-rencana', NOW(), NOW()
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
        WHERE a.module_id = 'eproc-rencana'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── Matriks RBAC bisnis ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v.group_id, 'eproc-rencana', v.action_id, NOW(), NOW()
        FROM (
            VALUES
                ('unit-pemohon', 'data_list'),
                ('unit-pemohon', 'rencana_list'),
                ('unit-pemohon', 'rencana_get'),
                ('unit-pemohon', 'rencana_insert'),
                ('unit-pemohon', 'rencana_update'),
                ('unit-pemohon', 'rencana_item_list'),
                ('unit-pemohon', 'rencana_item_insert'),
                ('unit-pemohon', 'rencana_item_update'),
                ('unit-pemohon', 'rencana_item_delete'),
                ('unit-pemohon', 'rencana_submit'),
                ('unit-pemohon', 'rencana_import'),
                ('approver', 'data_list'),
                ('approver', 'rencana_list'),
                ('approver', 'rencana_get'),
                ('approver', 'rencana_item_list')
        ) AS v(group_id, action_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups g WHERE g.group_id = v.group_id)
          AND EXISTS (
              SELECT 1 FROM %I.fw_actions a
              WHERE a.module_id = 'eproc-rencana' AND a.action_id = v.action_id
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul eproc-rencana terdaftar di schema %.', v_schema;
END $$;
