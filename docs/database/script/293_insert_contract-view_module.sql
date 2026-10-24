-- =============================================================================
-- 293 — Registrasi modul contract-view (profil pelaksanaan) + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : contract-view
-- module    : ContractView
-- onmenu=0, onview=panel — dibuka dari daftar contract lewat useContractView.
--
-- Action (service sama dengan modul contract):
--   data_list, contract_get, contract_activate, contract_update_meta,
--   contract_unit_picklist, document_list, document_upsert,
--   amendment_list, amendment_submit, amendment_approve
-- Riwayat aktivitas ikut payload contract_get (bukan action terpisah).
--
-- Assign (hanya bila grup ada), selaras modul contract:
--   developer, tim-pengadaan → semua action
--   contract-owner           → baca + ubah meta + dokumen + ajukan addendum + picklist unit
--   vendor                   → baca + catat dokumen non-final + daftar addendum
--   executive, keu           → baca + picklist unit + daftar dokumen + daftar addendum
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/293_insert_contract-view_module.sql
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
            'contract-view',
            'ContractView',
            'Detail Kontrak',
            'Profil pelaksanaan kontrak: ringkasan, dokumen, addendum, dan riwayat.',
            '012;Contract Management;ti ti-file-check/',
            'pi pi-eye',
            1,
            0,
            'panel',
            21,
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
            ('contract-view', 'data_list', 'data', 'list', 'Akses profil pelaksanaan kontrak', 0, NOW(), NOW()),
            ('contract-view', 'contract_get', 'contract', 'get', 'Detail hub kontrak termasuk riwayat', 0, NOW(), NOW()),
            ('contract-view', 'contract_activate', 'contract', 'activate', 'Aktifkan kontrak dari profil', 1, NOW(), NOW()),
            ('contract-view', 'contract_update_meta', 'contract', 'update_meta', 'Ubah data pelaksanaan kontrak', 1, NOW(), NOW()),
            ('contract-view', 'contract_unit_picklist', 'contract', 'unit_picklist', 'Pilihan unit pada form meta', 0, NOW(), NOW()),
            ('contract-view', 'document_list', 'document', 'list', 'Daftar dokumen pendukung kontrak', 0, NOW(), NOW()),
            ('contract-view', 'document_upsert', 'document', 'upsert', 'Catat atau ubah meta dokumen kontrak', 1, NOW(), NOW()),
            ('contract-view', 'amendment_list', 'amendment', 'list', 'Daftar addendum kontrak', 0, NOW(), NOW()),
            ('contract-view', 'amendment_submit', 'amendment', 'submit', 'Ajukan addendum kontrak', 1, NOW(), NOW()),
            ('contract-view', 'amendment_approve', 'amendment', 'approve', 'Setujui atau tolak addendum kontrak', 1, NOW(), NOW())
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
        'vendor',
        'executive',
        'keu'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'contract-view', NOW(), NOW()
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
            WHERE a.module_id = 'contract-view'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    -- ── contract-owner: baca + ubah meta + dokumen + ajukan addendum ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'contract-owner', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-view'
          AND a.action_id IN (
              'data_list', 'contract_get', 'contract_update_meta', 'contract_unit_picklist',
              'document_list', 'document_upsert', 'amendment_list', 'amendment_submit'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'contract-owner')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── vendor: baca + dokumen + daftar addendum ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-view'
          AND a.action_id IN (
              'data_list', 'contract_get', 'document_list', 'document_upsert', 'amendment_list'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── executive + keu: baca ──
    FOREACH v_gid IN ARRAY ARRAY['executive', 'keu']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract-view'
              AND a.action_id IN (
                  'data_list', 'contract_get', 'contract_unit_picklist',
                  'document_list', 'amendment_list'
              )
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '293: modul contract-view dicatat di schema % (grup yang belum ada dilewati).', v_schema;
END $$;
