-- =============================================================================
-- 052 — Registrasi modul eproc-penetapan + RBAC (Plan 13 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- module_id : eproc-penetapan
-- module    : EprocPenetapan
--
-- Action IDs (penuh untuk Task 2 handler + stub Fase 2 approval):
--   data_list,
--   penetapan_list, penetapan_get, penetapan_rekomendasi, penetapan_tetapkan,
--   penetapan_approve, penetapan_reject,
--   pic_list, pic_assign,
--   penetapan_paket_picklist, penetapan_hasil_picklist
--   (action_id = option_action)
--
-- Assign:
--   developer       → semua action modul
--   tim-pengadaan   → rekomendasi/tetapkan/PIC/picklist + baca
--   approver        → baca + approve/reject (Fase 2 stub)
--   executive       → baca opsional
--
-- Mutasi: log=1 pada rekomendasi, tetapkan, approve, reject, pic_assign
--
-- Prasyarat: 029 (grup bisnis) + 051 (tabel domain, opsional untuk registrasi fw_*)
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
            'eproc-penetapan',
            'EprocPenetapan',
            'Penetapan Pemenang & PIC',
            'Rekomendasi & penetapan pemenang dari evaluasi_hasil; Assign PIC. Approval opsional Fase 2.',
            '010;E-Procurement;ti ti-building/',
            'ti ti-trophy',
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
            ('eproc-penetapan', 'data_list', 'data', 'list', 'Akses modul penetapan', 0, NOW(), NOW()),
            ('eproc-penetapan', 'penetapan_list', 'penetapan', 'list', 'Daftar penetapan', 0, NOW(), NOW()),
            ('eproc-penetapan', 'penetapan_get', 'penetapan', 'get', 'Detail penetapan', 0, NOW(), NOW()),
            ('eproc-penetapan', 'penetapan_rekomendasi', 'penetapan', 'rekomendasi', 'Ajukan/ubah rekomendasi pemenang', 1, NOW(), NOW()),
            ('eproc-penetapan', 'penetapan_tetapkan', 'penetapan', 'tetapkan', 'Tetapkan pemenang (wajib evaluasi_hasil)', 1, NOW(), NOW()),
            ('eproc-penetapan', 'penetapan_approve', 'penetapan', 'approve', 'Setujui penetapan (Fase 2 stub)', 1, NOW(), NOW()),
            ('eproc-penetapan', 'penetapan_reject', 'penetapan', 'reject', 'Tolak penetapan (Fase 2 stub)', 1, NOW(), NOW()),
            ('eproc-penetapan', 'pic_list', 'pic', 'list', 'Daftar PIC per paket', 0, NOW(), NOW()),
            ('eproc-penetapan', 'pic_assign', 'pic', 'assign', 'Assign/ganti PIC aktif', 1, NOW(), NOW()),
            ('eproc-penetapan', 'penetapan_paket_picklist', 'penetapan', 'paket_picklist', 'Picklist paket untuk penetapan', 0, NOW(), NOW()),
            ('eproc-penetapan', 'penetapan_hasil_picklist', 'penetapan', 'hasil_picklist', 'Picklist ranking evaluasi_hasil', 0, NOW(), NOW())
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
        'approver',
        'executive'
    ]
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'eproc-penetapan', NOW(), NOW()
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
        WHERE a.module_id = 'eproc-penetapan'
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
        WHERE a.module_id = 'eproc-penetapan'
          AND a.action_id IN (
              'data_list',
              'penetapan_list', 'penetapan_get',
              'penetapan_rekomendasi', 'penetapan_tetapkan',
              'pic_list', 'pic_assign',
              'penetapan_paket_picklist', 'penetapan_hasil_picklist'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── approver: baca + approve/reject (Fase 2) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'approver', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-penetapan'
          AND a.action_id IN (
              'data_list',
              'penetapan_list', 'penetapan_get',
              'penetapan_approve', 'penetapan_reject'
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
        WHERE a.module_id = 'eproc-penetapan'
          AND a.action_id IN (
              'data_list',
              'penetapan_list', 'penetapan_get',
              'pic_list'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul eproc-penetapan terdaftar di schema %.', v_schema;
END $$;
