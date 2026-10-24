-- =============================================================================
-- 291 — Registrasi modul contract-closure (penutupan) + RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : contract-closure
-- module    : ContractClosure
--
-- Menggantikan layar penutupan modul `kontrak` (modul lama belum dicabut — skrip 292).
-- Tidak mendaftarkan bast_submit / bast_approve / bast_reject (milik contract-bast).
--
-- Action (action_id domain tetap):
--   data_list,
--   kontrak_list, kontrak_get, kontrak_insert, kontrak_versi_add,
--   po_spk_upsert, agreement_upsert, kontrak_paket_picklist,
--   kontrak_handoff_legal, kontrak_return_legal,
--   kick_off_upsert, kick_off_list, kontrak_tutup_simple, kontrak_tte_sign,
--   kontrak_saya_list, kontrak_saya_get
--
-- Assign (hanya bila grup ada):
--   developer      → semua action
--   tim-pengadaan  → kelola penutupan (tanpa return Legal)
--   legal          → baca + handoff/return + TTE
--   executive      → baca + daftar Kick Off
--   vendor         → hanya kontrak_saya_* (tanpa data_list / kontrak_list)
-- Pemeriksa BAST tidak diberi hak: keputusan BAST ada di contract-bast.
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/291_insert_contract-closure_module.sql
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
            'contract-closure',
            'ContractClosure',
            'Penutupan Kontrak',
            'PO/SPK, Agreement, Kick Off, handoff Legal, dan pencatatan TTE. BAST ada di modul terpisah.',
            '012;Contract Management;ti ti-file-check/',
            'ti ti-file-check',
            1,
            1,
            'tabpanel',
            18,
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
            ('contract-closure', 'data_list', 'data', 'list', 'Akses modul penutupan kontrak', 0, NOW(), NOW()),
            ('contract-closure', 'kontrak_list', 'kontrak', 'list', 'Daftar kontrak penutupan', 0, NOW(), NOW()),
            ('contract-closure', 'kontrak_get', 'kontrak', 'get', 'Detail kontrak penutupan', 0, NOW(), NOW()),
            ('contract-closure', 'kontrak_insert', 'kontrak', 'insert', 'Buat kontrak dari penetapan ditetapkan', 1, NOW(), NOW()),
            ('contract-closure', 'kontrak_versi_add', 'kontrak', 'versi_add', 'Tambah versi dokumen kontrak', 1, NOW(), NOW()),
            ('contract-closure', 'po_spk_upsert', 'po_spk', 'upsert', 'Buat/ubah PO/SPK + ToP', 0, NOW(), NOW()),
            ('contract-closure', 'agreement_upsert', 'agreement', 'upsert', 'Buat/ubah Agreement', 0, NOW(), NOW()),
            ('contract-closure', 'kontrak_paket_picklist', 'kontrak', 'paket_picklist', 'Picklist paket siap kontrak', 0, NOW(), NOW()),
            ('contract-closure', 'kontrak_handoff_legal', 'kontrak', 'handoff_legal', 'Handoff kontrak ke Legal (pola A)', 1, NOW(), NOW()),
            ('contract-closure', 'kontrak_return_legal', 'kontrak', 'return_legal', 'Kembalikan kontrak dari Legal ke pengadaan', 1, NOW(), NOW()),
            ('contract-closure', 'kick_off_upsert', 'kick_off', 'upsert', 'Buat/ubah jadwal Kick Off + notulen', 0, NOW(), NOW()),
            ('contract-closure', 'kick_off_list', 'kick_off', 'list', 'Daftar Kick Off per kontrak', 0, NOW(), NOW()),
            ('contract-closure', 'kontrak_tutup_simple', 'kontrak', 'tutup_simple', 'Tutup kontrak pola SPK sederhana (pola C)', 1, NOW(), NOW()),
            ('contract-closure', 'kontrak_tte_sign', 'kontrak_tte', 'sign', 'Catat tanda tangan elektronik dokumen kontrak', 1, NOW(), NOW()),
            ('contract-closure', 'kontrak_saya_list', 'kontrak', 'saya_list', 'Daftar kontrak milik penyedia', 0, NOW(), NOW()),
            ('contract-closure', 'kontrak_saya_get', 'kontrak', 'saya_get', 'Detail kontrak milik penyedia', 0, NOW(), NOW())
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
        'executive',
        'vendor'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'contract-closure', NOW(), NOW()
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
        WHERE a.module_id = 'contract-closure'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── tim-pengadaan: kelola penutupan ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'tim-pengadaan', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-closure'
          AND a.action_id IN (
              'data_list',
              'kontrak_list', 'kontrak_get', 'kontrak_insert', 'kontrak_versi_add',
              'po_spk_upsert', 'agreement_upsert',
              'kontrak_paket_picklist',
              'kontrak_handoff_legal',
              'kick_off_upsert', 'kick_off_list',
              'kontrak_tutup_simple', 'kontrak_tte_sign'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── legal: baca + handoff/return + TTE ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'legal', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-closure'
          AND a.action_id IN (
              'data_list',
              'kontrak_list', 'kontrak_get',
              'kontrak_handoff_legal', 'kontrak_return_legal',
              'kontrak_tte_sign'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'legal')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── executive: baca ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-closure'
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

    -- ── vendor: hanya baca milik sendiri (tanpa kontrak_list agar UI penyedia terpisah) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-closure'
          AND a.action_id IN ('kontrak_saya_list', 'kontrak_saya_get')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul contract-closure terdaftar di schema %.', v_schema;
END $$;
