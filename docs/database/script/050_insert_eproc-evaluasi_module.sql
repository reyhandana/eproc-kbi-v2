-- =============================================================================
-- 050 — Registrasi modul eproc-evaluasi + RBAC (Plan 12 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- module_id : eproc-evaluasi
-- module    : EprocEvaluasi
--
-- Action IDs (penuh untuk Task 2 handler + stub Fase 2):
--   data_list,
--   evaluasi_skor_list, evaluasi_skor_submit,
--   evaluasi_hasil_hitung, evaluasi_hasil_get,
--   negosiasi_list, negosiasi_upsert, negosiasi_submit_ba,
--   evaluasi_paket_picklist,
--   mpv_list, mpv_upsert, fppmkl_list, fppmkl_upsert,
--   sanggah_list, sanggah_upsert
--   (action_id = option_action)
--
-- Assign:
--   developer       → semua action modul
--   tim-pengadaan   → skor/hitung/negosiasi/picklist + stub Fase 2
--   tim-pemeriksa   → baca hasil + list negosiasi (BA — runtime Task 2)
--   approver        → baca hasil
--   executive       → baca opsional
--
-- Mutasi: log=1 pada skor_submit, hasil_hitung, negosiasi_*, mpv/fppmkl/sanggah upsert
--
-- Prasyarat: 029 (grup bisnis) + 049 (tabel domain, opsional untuk registrasi fw_*)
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
            'eproc-evaluasi',
            'EprocEvaluasi',
            'Evaluasi & Ranking',
            'Mesin evaluasi skor/hasil (lowest_price, weighted_scoring), negosiasi+BA; MPV/FPPMKL/sanggah Fase 2.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-clipboard-check',
            1,
            1,
            'tabpanel',
            17,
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
            ('eproc-evaluasi', 'data_list', 'data', 'list', 'Akses modul evaluasi', 0, NOW(), NOW()),
            ('eproc-evaluasi', 'evaluasi_skor_list', 'evaluasi_skor', 'list', 'Daftar skor evaluasi', 0, NOW(), NOW()),
            ('eproc-evaluasi', 'evaluasi_skor_submit', 'evaluasi_skor', 'submit', 'Submit/upsert skor manual (tolak harga_otomatis)', 1, NOW(), NOW()),
            ('eproc-evaluasi', 'evaluasi_hasil_hitung', 'evaluasi_hasil', 'hitung', 'Hitung dan snapshot hasil ranking', 1, NOW(), NOW()),
            ('eproc-evaluasi', 'evaluasi_hasil_get', 'evaluasi_hasil', 'get', 'Ambil hasil ranking/snapshot', 0, NOW(), NOW()),
            ('eproc-evaluasi', 'negosiasi_list', 'negosiasi', 'list', 'Daftar negosiasi', 0, NOW(), NOW()),
            ('eproc-evaluasi', 'negosiasi_upsert', 'negosiasi', 'upsert', 'Buat/ubah ronde negosiasi', 1, NOW(), NOW()),
            ('eproc-evaluasi', 'negosiasi_submit_ba', 'negosiasi', 'submit_ba', 'Simpan URL BA negosiasi', 1, NOW(), NOW()),
            ('eproc-evaluasi', 'evaluasi_paket_picklist', 'evaluasi', 'paket_picklist', 'Picklist paket untuk evaluasi', 0, NOW(), NOW()),
            ('eproc-evaluasi', 'mpv_list', 'mpv', 'list', 'List MPV (Fase 2 stub)', 0, NOW(), NOW()),
            ('eproc-evaluasi', 'mpv_upsert', 'mpv', 'upsert', 'Upsert MPV (Fase 2 stub)', 1, NOW(), NOW()),
            ('eproc-evaluasi', 'fppmkl_list', 'fppmkl', 'list', 'List FPPMKL (Fase 2 stub)', 0, NOW(), NOW()),
            ('eproc-evaluasi', 'fppmkl_upsert', 'fppmkl', 'upsert', 'Upsert FPPMKL (Fase 2 stub)', 1, NOW(), NOW()),
            ('eproc-evaluasi', 'sanggah_list', 'sanggah', 'list', 'List sanggah (Fase 2 stub)', 0, NOW(), NOW()),
            ('eproc-evaluasi', 'sanggah_upsert', 'sanggah', 'upsert', 'Upsert sanggah (Fase 2 stub)', 1, NOW(), NOW())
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
        'tim-pemeriksa',
        'approver',
        'executive'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'eproc-evaluasi', NOW(), NOW()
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
        WHERE a.module_id = 'eproc-evaluasi'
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
        WHERE a.module_id = 'eproc-evaluasi'
          AND a.action_id IN (
              'data_list',
              'evaluasi_skor_list', 'evaluasi_skor_submit',
              'evaluasi_hasil_hitung', 'evaluasi_hasil_get',
              'negosiasi_list', 'negosiasi_upsert', 'negosiasi_submit_ba',
              'evaluasi_paket_picklist',
              'mpv_list', 'mpv_upsert',
              'fppmkl_list', 'fppmkl_upsert',
              'sanggah_list', 'sanggah_upsert'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── tim-pemeriksa: baca hasil + negosiasi (BA) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'tim-pemeriksa', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-evaluasi'
          AND a.action_id IN (
              'data_list',
              'evaluasi_hasil_get',
              'negosiasi_list'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pemeriksa')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── approver: baca hasil ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'approver', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-evaluasi'
          AND a.action_id IN (
              'data_list',
              'evaluasi_hasil_get'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'approver')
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
        WHERE a.module_id = 'eproc-evaluasi'
          AND a.action_id IN (
              'data_list',
              'evaluasi_skor_list',
              'evaluasi_hasil_get'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul eproc-evaluasi terdaftar di schema %.', v_schema;
END $$;
