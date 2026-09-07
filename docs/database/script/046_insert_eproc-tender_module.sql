-- =============================================================================
-- 046 — Registrasi modul eproc-tender + RBAC (Plan 10 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- module_id : eproc-tender
-- module    : EprocTender
--
-- Action IDs (penuh untuk Task 2 handler):
--   data_list, paket_publik_list, undangan_kirim, apply_paket,
--   aanwijzing_get, aanwijzing_upsert, aanwijzing_presensi_set,
--   aanwijzing_tanya_insert, aanwijzing_jawab,
--   beauty_contest_list, beauty_contest_upsert, beauty_contest_skor,
--   tender_paket_picklist, tender_vendor_picklist
--
-- Assign:
--   developer      → semua action modul
--   tim-pengadaan  → panitia (undangan, aanwijzing*, beauty_contest*, picklist, baca)
--   vendor         → own-data (list publik, apply, presensi, tanya, baca undangan/aanwijzing/BC)
--   executive      → baca opsional
--
-- Mutasi: log=1 pada undangan_kirim, apply_paket, aanwijzing_upsert,
--         aanwijzing_presensi_set, aanwijzing_tanya_insert, aanwijzing_jawab,
--         beauty_contest_upsert, beauty_contest_skor
--
-- Prasyarat: 029 (grup bisnis) + 045 (tabel domain, opsional untuk registrasi fw_*)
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
            'eproc-tender',
            'EprocTender',
            'Tender & Aanwijzing',
            'Portal paket published, undangan/apply vendor, aanwijzing, dan beauty contest (non-harga).',
            '010;E-Procurement;ti ti-building/',
            'ti ti-speakerphone',
            1,
            1,
            'tabpanel',
            15,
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
            ('eproc-tender', 'data_list', 'data', 'list', 'Akses modul tender', 0, NOW(), NOW()),
            ('eproc-tender', 'paket_publik_list', 'paket_publik', 'list', 'Daftar paket published (portal MVP)', 0, NOW(), NOW()),
            ('eproc-tender', 'undangan_kirim', 'undangan', 'kirim', 'Kirim undangan terbatas ke vendor', 1, NOW(), NOW()),
            ('eproc-tender', 'apply_paket', 'apply', 'paket', 'Vendor apply terbuka ke paket (+ filter KBLI)', 1, NOW(), NOW()),
            ('eproc-tender', 'aanwijzing_get', 'aanwijzing', 'get', 'Detail meeting aanwijzing', 0, NOW(), NOW()),
            ('eproc-tender', 'aanwijzing_upsert', 'aanwijzing', 'upsert', 'Buat/ubah jadwal lokasi notulen aanwijzing', 1, NOW(), NOW()),
            ('eproc-tender', 'aanwijzing_presensi_set', 'aanwijzing_presensi', 'set', 'Set kehadiran aanwijzing', 1, NOW(), NOW()),
            ('eproc-tender', 'aanwijzing_tanya_insert', 'aanwijzing_tanya', 'insert', 'Vendor ajukan pertanyaan aanwijzing', 1, NOW(), NOW()),
            ('eproc-tender', 'aanwijzing_jawab', 'aanwijzing', 'jawab', 'Panitia jawab Q&A aanwijzing', 1, NOW(), NOW()),
            ('eproc-tender', 'beauty_contest_list', 'beauty_contest', 'list', 'Daftar beauty contest', 0, NOW(), NOW()),
            ('eproc-tender', 'beauty_contest_upsert', 'beauty_contest', 'upsert', 'Upsert jadwal/catatan beauty contest', 1, NOW(), NOW()),
            ('eproc-tender', 'beauty_contest_skor', 'beauty_contest', 'skor', 'Isi skor beauty contest', 1, NOW(), NOW()),
            ('eproc-tender', 'tender_paket_picklist', 'tender', 'paket_picklist', 'Picklist paket untuk undangan/aanwijzing', 0, NOW(), NOW()),
            ('eproc-tender', 'tender_vendor_picklist', 'tender', 'vendor_picklist', 'Picklist vendor aktif (undangan)', 0, NOW(), NOW())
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
        'vendor',
        'executive'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'eproc-tender', NOW(), NOW()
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
        WHERE a.module_id = 'eproc-tender'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── tim-pengadaan: panitia (semua kecuali apply_paket & tanya vendor-only tetap ikut agar bisa bantu) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'tim-pengadaan', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-tender'
          AND a.action_id IN (
              'data_list', 'paket_publik_list', 'undangan_kirim',
              'aanwijzing_get', 'aanwijzing_upsert', 'aanwijzing_presensi_set', 'aanwijzing_jawab',
              'beauty_contest_list', 'beauty_contest_upsert', 'beauty_contest_skor',
              'tender_paket_picklist', 'tender_vendor_picklist'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── vendor: own-data ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-tender'
          AND a.action_id IN (
              'data_list', 'paket_publik_list', 'apply_paket',
              'aanwijzing_get', 'aanwijzing_presensi_set', 'aanwijzing_tanya_insert',
              'beauty_contest_list'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'vendor')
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
        WHERE a.module_id = 'eproc-tender'
          AND a.action_id IN (
              'data_list', 'paket_publik_list', 'aanwijzing_get', 'beauty_contest_list'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul eproc-tender terdaftar di schema %.', v_schema;
END $$;
