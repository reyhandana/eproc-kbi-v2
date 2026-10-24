-- =============================================================================
-- 294 — Registrasi modul contract-edit (form setup meta) + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : contract-edit
-- module    : ContractEdit
-- onmenu=0, onview=panel — dibuka dari daftar contract / profil contract-view
-- lewat useContractEdit.
--
-- Action (service sama dengan modul contract):
--   data_list, contract_get, contract_update_meta, contract_activate,
--   contract_unit_picklist, contract_pic_picklist
-- Insert header tidak ada di modul ini (header lahir dari penutupan).
--
-- Assign (hanya bila grup ada):
--   developer, tim-pengadaan → semua action
--   contract-owner           → baca + ubah meta + picklist (tanpa aktifkan)
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/294_insert_contract-edit_module.sql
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
            'contract-edit',
            'ContractEdit',
            'Setup Kontrak',
            'Lengkapi judul, jenis, metode, penanggung jawab, dan periode kontrak.',
            '012;Contract Management;ti ti-file-check/',
            'pi pi-pencil',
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
            ('contract-edit', 'data_list', 'data', 'list', 'Akses form setup kontrak', 0, NOW(), NOW()),
            ('contract-edit', 'contract_get', 'contract', 'get', 'Header kontrak untuk form setup', 0, NOW(), NOW()),
            ('contract-edit', 'contract_update_meta', 'contract', 'update_meta', 'Simpan data pelaksanaan kontrak', 1, NOW(), NOW()),
            ('contract-edit', 'contract_activate', 'contract', 'activate', 'Aktifkan kontrak dari service yang sama', 1, NOW(), NOW()),
            ('contract-edit', 'contract_unit_picklist', 'contract', 'unit_picklist', 'Pilihan unit pada form setup', 0, NOW(), NOW()),
            ('contract-edit', 'contract_pic_picklist', 'contract', 'pic_picklist', 'Pilihan penanggung jawab kontrak', 0, NOW(), NOW())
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
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'contract-owner']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'contract-edit', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    -- ── developer + tim-pengadaan: semua action ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract-edit'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    -- ── contract-owner: baca + ubah meta + picklist (tanpa aktifkan) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'contract-owner', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-edit'
          AND a.action_id IN (
              'data_list', 'contract_get', 'contract_update_meta',
              'contract_unit_picklist', 'contract_pic_picklist'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'contract-owner')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE '294: modul contract-edit dicatat di schema % (grup yang belum ada dilewati).', v_schema;
END $$;
