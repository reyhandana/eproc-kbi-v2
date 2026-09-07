-- =============================================================================
-- 054 — Registrasi modul eproc-kontrak + RBAC (Plan 14 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- module_id : eproc-kontrak
-- module    : EprocKontrak
--
-- Action IDs (MVP + stub Fase 2):
--   data_list,
--   kontrak_list, kontrak_get, kontrak_insert, kontrak_versi_add,
--   po_spk_upsert, agreement_upsert,
--   bast_submit, bast_approve, bast_reject,
--   kontrak_paket_picklist,
--   kontrak_handoff_legal, kontrak_return_legal,
--   kick_off_upsert, kick_off_list
--   (action_id = option_action)
--
-- Assign:
--   developer         → semua action modul
--   tim-pengadaan     → insert/versi/PO/Agreement/BAST submit/picklist + baca
--   legal             → baca + handoff/return (pola A stub)
--   pemeriksa-bast    → baca + bast approve/reject
--   executive         → baca opsional
--
-- Mutasi sensitif: log=1 pada insert, versi_add, bast_approve/reject, handoff/return
--
-- Prasyarat: 029 (grup bisnis) + 053 (tabel domain, opsional untuk registrasi fw_*)
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE
-- Setelah eksekusi: restart API bila perlu, login ulang agar permission boot terbarui
-- Eksekusi manual user — jangan dijalankan oleh agent tanpa konfirmasi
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
            'eproc-kontrak',
            'EprocKontrak',
            'Kontrak & Penutupan',
            'Objek kontrak: pola B PO/SPK+Agreement+BAST (MVP); handoff Legal & Kick Off Fase 2; versioning.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-file-check',
            1,
            1,
            'tabpanel',
            19,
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
            ('eproc-kontrak', 'data_list', 'data', 'list', 'Akses modul kontrak', 0, NOW(), NOW()),
            ('eproc-kontrak', 'kontrak_list', 'kontrak', 'list', 'Daftar kontrak', 0, NOW(), NOW()),
            ('eproc-kontrak', 'kontrak_get', 'kontrak', 'get', 'Detail kontrak', 0, NOW(), NOW()),
            ('eproc-kontrak', 'kontrak_insert', 'kontrak', 'insert', 'Buat kontrak dari penetapan ditetapkan', 1, NOW(), NOW()),
            ('eproc-kontrak', 'kontrak_versi_add', 'kontrak', 'versi_add', 'Tambah versi dokumen kontrak', 1, NOW(), NOW()),
            ('eproc-kontrak', 'po_spk_upsert', 'po_spk', 'upsert', 'Buat/ubah PO/SPK + ToP', 0, NOW(), NOW()),
            ('eproc-kontrak', 'agreement_upsert', 'agreement', 'upsert', 'Buat/ubah Agreement', 0, NOW(), NOW()),
            ('eproc-kontrak', 'bast_submit', 'bast', 'submit', 'Ajukan BAST', 0, NOW(), NOW()),
            ('eproc-kontrak', 'bast_approve', 'bast', 'approve', 'Setujui BAST', 1, NOW(), NOW()),
            ('eproc-kontrak', 'bast_reject', 'bast', 'reject', 'Tolak BAST', 1, NOW(), NOW()),
            ('eproc-kontrak', 'kontrak_paket_picklist', 'kontrak', 'paket_picklist', 'Picklist paket siap kontrak', 0, NOW(), NOW()),
            ('eproc-kontrak', 'kontrak_handoff_legal', 'kontrak', 'handoff_legal', 'Handoff ke Legal (Fase 2 stub)', 1, NOW(), NOW()),
            ('eproc-kontrak', 'kontrak_return_legal', 'kontrak', 'return_legal', 'Kembalikan ke pengadaan (Fase 2 stub)', 1, NOW(), NOW()),
            ('eproc-kontrak', 'kick_off_upsert', 'kick_off', 'upsert', 'Buat/ubah Kick Off (Fase 2 stub)', 0, NOW(), NOW()),
            ('eproc-kontrak', 'kick_off_list', 'kick_off', 'list', 'Daftar Kick Off (Fase 2 stub)', 0, NOW(), NOW())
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
        'legal',
        'pemeriksa-bast',
        'executive'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'eproc-kontrak', NOW(), NOW()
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
        WHERE a.module_id = 'eproc-kontrak'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── tim-pengadaan: pola B/C panitia ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'tim-pengadaan', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-kontrak'
          AND a.action_id IN (
              'data_list',
              'kontrak_list', 'kontrak_get', 'kontrak_insert', 'kontrak_versi_add',
              'po_spk_upsert', 'agreement_upsert',
              'bast_submit',
              'kontrak_paket_picklist',
              'kontrak_handoff_legal',
              'kick_off_upsert', 'kick_off_list'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── legal: baca + handoff/return (pola A stub) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'legal', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-kontrak'
          AND a.action_id IN (
              'data_list',
              'kontrak_list', 'kontrak_get',
              'kontrak_handoff_legal', 'kontrak_return_legal'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'legal')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── pemeriksa-bast: baca + approve/reject ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'pemeriksa-bast', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-kontrak'
          AND a.action_id IN (
              'data_list',
              'kontrak_list', 'kontrak_get',
              'bast_approve', 'bast_reject'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'pemeriksa-bast')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── executive: baca opsional ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-kontrak'
          AND a.action_id IN (
              'data_list',
              'kontrak_list', 'kontrak_get',
              'kick_off_list'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul eproc-kontrak terdaftar di schema %.', v_schema;
END $$;
