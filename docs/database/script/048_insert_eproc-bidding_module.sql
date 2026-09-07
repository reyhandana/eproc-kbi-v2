-- =============================================================================
-- 048 — Registrasi modul eproc-bidding + RBAC (Plan 11 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- module_id : eproc-bidding
-- module    : EprocBidding
--
-- Action IDs (penuh untuk Task 2 handler + stub lelang Fase 3):
--   data_list,
--   bidding_ronde_list, bidding_ronde_konfigurasi, bidding_ronde_buka,
--   bidding_ronde_tutup, bidding_ronde_peserta_filter,
--   bidding_submission_submit, bidding_submission_list, bidding_submission_buka,
--   bidding_tipe_ronde_picklist, bidding_paket_tahap_picklist,
--   lelang_konfigurasi, lelang_buka, lelang_tutup, lelang_bid_submit,
--   lelang_leaderboard  (action_id = option_action; bukan Tech Spec lelang_leaderboard_get)
--
-- Assign:
--   developer      → semua action modul
--   tim-pengadaan  → panitia (ronde*, submission list/buka, picklist, lelang panitia)
--   vendor         → own-data (list, submit, leaderboard stub)
--   executive      → baca opsional
--
-- Mutasi: log=1 pada konfigurasi/buka/tutup/filter/submit/unseal + lelang mutasi
--
-- Prasyarat: 029 (grup bisnis) + 047 (tabel domain, opsional untuk registrasi fw_*)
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
            'eproc-bidding',
            'EprocBidding',
            'e-Bidding & Lelang',
            'Mesin ronde e-Bidding dinamis (sealed submission) dan Reverse Auction (Fase 3 stub).',
            '010;E-Procurement;ti ti-building/',
            'ti ti-gavel',
            1,
            1,
            'tabpanel',
            16,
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
            ('eproc-bidding', 'data_list', 'data', 'list', 'Akses modul e-Bidding', 0, NOW(), NOW()),
            ('eproc-bidding', 'bidding_ronde_list', 'bidding_ronde', 'list', 'Daftar ronde per tahap/paket', 0, NOW(), NOW()),
            ('eproc-bidding', 'bidding_ronde_konfigurasi', 'bidding_ronde', 'konfigurasi', 'Buat/ubah konfigurasi ronde draft', 1, NOW(), NOW()),
            ('eproc-bidding', 'bidding_ronde_buka', 'bidding_ronde', 'buka', 'Buka ronde (draft → ongoing)', 1, NOW(), NOW()),
            ('eproc-bidding', 'bidding_ronde_tutup', 'bidding_ronde', 'tutup', 'Tutup ronde (ongoing → closed)', 1, NOW(), NOW()),
            ('eproc-bidding', 'bidding_ronde_peserta_filter', 'bidding_ronde_peserta', 'filter', 'Filter peserta ronde (include/exclude/withdrawn)', 1, NOW(), NOW()),
            ('eproc-bidding', 'bidding_submission_submit', 'bidding_submission', 'submit', 'Vendor submit sealed (own-data)', 1, NOW(), NOW()),
            ('eproc-bidding', 'bidding_submission_list', 'bidding_submission', 'list', 'Daftar submission (vendor: own-data)', 0, NOW(), NOW()),
            ('eproc-bidding', 'bidding_submission_buka', 'bidding_submission', 'buka', 'Unseal submission setelah ronde closed', 1, NOW(), NOW()),
            ('eproc-bidding', 'bidding_tipe_ronde_picklist', 'bidding_tipe_ronde', 'picklist', 'Picklist tipe ronde master', 0, NOW(), NOW()),
            ('eproc-bidding', 'bidding_paket_tahap_picklist', 'bidding', 'paket_tahap_picklist', 'Picklist paket_tahap bidding', 0, NOW(), NOW()),
            ('eproc-bidding', 'lelang_konfigurasi', 'lelang', 'konfigurasi', 'Konfigurasi lelang (Fase 3 stub)', 1, NOW(), NOW()),
            ('eproc-bidding', 'lelang_buka', 'lelang', 'buka', 'Buka lelang (Fase 3 stub)', 1, NOW(), NOW()),
            ('eproc-bidding', 'lelang_tutup', 'lelang', 'tutup', 'Tutup lelang (Fase 3 stub)', 1, NOW(), NOW()),
            ('eproc-bidding', 'lelang_bid_submit', 'lelang_bid', 'submit', 'Submit bid lelang (Fase 3 stub; own-data)', 1, NOW(), NOW()),
            ('eproc-bidding', 'lelang_leaderboard', 'lelang', 'leaderboard', 'Leaderboard lelang (Fase 3 stub)', 0, NOW(), NOW())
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
            SELECT %L, 'eproc-bidding', NOW(), NOW()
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
        WHERE a.module_id = 'eproc-bidding'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── tim-pengadaan: panitia ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'tim-pengadaan', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-bidding'
          AND a.action_id IN (
              'data_list',
              'bidding_ronde_list', 'bidding_ronde_konfigurasi', 'bidding_ronde_buka',
              'bidding_ronde_tutup', 'bidding_ronde_peserta_filter',
              'bidding_submission_list', 'bidding_submission_buka',
              'bidding_tipe_ronde_picklist', 'bidding_paket_tahap_picklist',
              'lelang_konfigurasi', 'lelang_buka', 'lelang_tutup', 'lelang_leaderboard'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── vendor: own-data (+ stub lelang) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-bidding'
          AND a.action_id IN (
              'data_list',
              'bidding_ronde_list',
              'bidding_submission_submit', 'bidding_submission_list',
              'lelang_bid_submit', 'lelang_leaderboard'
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
        WHERE a.module_id = 'eproc-bidding'
          AND a.action_id IN (
              'data_list',
              'bidding_ronde_list',
              'bidding_submission_list',
              'lelang_leaderboard'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul eproc-bidding terdaftar di schema %.', v_schema;
END $$;
