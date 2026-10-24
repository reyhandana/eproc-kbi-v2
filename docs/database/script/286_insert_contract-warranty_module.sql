-- =============================================================================
-- 286 — Registrasi modul contract-warranty (garansi, klaim, retensi)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : contract-warranty
-- module    : ContractWarranty
--
-- Action:
--   data_list, warranty_list, warranty_upsert, claim_submit,
--   claim_resolve, retention_release
--
-- Assign (hanya bila grup ada):
--   developer        → semua action
--   tim-pengadaan    → semua action
--   contract-owner   → catat masa, ajukan dan tindak lanjut klaim
--   pengawas-teknis  → baca + tindak lanjut klaim
--   keu              → baca + lepas retensi
--   vendor           → baca + ajukan klaim milik sendiri (filter di service)
--   executive        → baca
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/286_insert_contract-warranty_module.sql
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
            'contract-warranty',
            'ContractWarranty',
            'Garansi & Pemeliharaan',
            'Masa garansi, klaim kerusakan, dan pelepasan retensi.',
            '012;Contract Management;ti ti-shield/',
            'ti ti-shield',
            1,
            1,
            'tabpanel',
            24,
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
            ('contract-warranty', 'data_list', 'data', 'list', 'Akses modul garansi', 0, NOW(), NOW()),
            ('contract-warranty', 'warranty_list', 'warranty', 'list', 'Daftar masa garansi dan klaim', 0, NOW(), NOW()),
            ('contract-warranty', 'warranty_upsert', 'warranty', 'upsert', 'Tambah atau ubah masa garansi', 1, NOW(), NOW()),
            ('contract-warranty', 'claim_submit', 'claim', 'submit', 'Ajukan klaim garansi', 1, NOW(), NOW()),
            ('contract-warranty', 'claim_resolve', 'claim', 'resolve', 'Tindak lanjut klaim garansi', 1, NOW(), NOW()),
            ('contract-warranty', 'retention_release', 'retention', 'release', 'Lepas retensi', 1, NOW(), NOW())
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
        'tim-pengadaan',
        'contract-owner',
        'pengawas-teknis',
        'keu',
        'vendor',
        'executive'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'contract-warranty', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-warranty'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'tim-pengadaan', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-warranty'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'contract-owner', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-warranty'
          AND a.action_id IN (
              'data_list', 'warranty_list', 'warranty_upsert', 'claim_submit', 'claim_resolve'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'contract-owner')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'pengawas-teknis', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-warranty'
          AND a.action_id IN ('data_list', 'warranty_list', 'claim_resolve')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'pengawas-teknis')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'keu', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-warranty'
          AND a.action_id IN ('data_list', 'warranty_list', 'retention_release')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'keu')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-warranty'
          AND a.action_id IN ('data_list', 'warranty_list', 'claim_submit')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-warranty'
          AND a.action_id IN ('data_list', 'warranty_list')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE '286: modul contract-warranty dicatat di schema % (grup yang belum ada dilewati).', v_schema;
END $$;
