-- =============================================================================
-- 295 — Registrasi modul contract-bast-view (profil BAST) + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : contract-bast-view
-- module    : ContractBastView
-- onmenu=0, onview=panel — dibuka dari daftar contract-bast lewat useContractBastView.
--
-- Action (service sama dengan modul contract-bast):
--   data_list, bast_get, bast_approve, bast_reject
-- Pengajuan, inspeksi, dan temuan tetap di contract-bast.
--
-- Assign (hanya bila grup ada):
--   developer                         → semua action
--   pemeriksa-bast                    → semua action
--   tim-pengadaan, vendor, pengawas-teknis,
--   contract-owner, executive         → baca
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/295_insert_contract-bast-view_module.sql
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
            'contract-bast-view',
            'ContractBastView',
            'Detail BAST',
            'Profil berita acara: ringkasan, pratinjau dokumen, dan keputusan.',
            '012;Contract Management;ti ti-clipboard-check/',
            'pi pi-eye',
            1,
            0,
            'panel',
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
            ('contract-bast-view', 'data_list', 'data', 'list', 'Akses profil BAST', 0, NOW(), NOW()),
            ('contract-bast-view', 'bast_get', 'bast', 'get', 'Detail BAST', 0, NOW(), NOW()),
            ('contract-bast-view', 'bast_approve', 'bast', 'approve', 'Setujui BAST dari profil', 1, NOW(), NOW()),
            ('contract-bast-view', 'bast_reject', 'bast', 'reject', 'Tolak BAST dari profil', 1, NOW(), NOW())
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
        'pemeriksa-bast',
        'vendor',
        'pengawas-teknis',
        'contract-owner',
        'executive'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'contract-bast-view', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    -- ── developer + pemeriksa-bast: semua action ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'pemeriksa-bast']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract-bast-view'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    -- ── baca saja ──
    FOREACH v_gid IN ARRAY ARRAY[
        'tim-pengadaan',
        'vendor',
        'pengawas-teknis',
        'contract-owner',
        'executive'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract-bast-view'
              AND a.action_id IN ('data_list', 'bast_get')
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '295: modul contract-bast-view dicatat di schema % (grup yang belum ada dilewati).', v_schema;
END $$;
