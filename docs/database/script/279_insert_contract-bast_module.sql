-- =============================================================================
-- 279 — Registrasi modul contract-bast + pindah aksi BAST dari kontrak
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- module_id : contract-bast
-- module    : ContractBast
--
-- Action:
--   data_list, bast_list, bast_get, bast_submit, bast_approve, bast_reject,
--   handover_submit, handover_inspect, finding_upsert
--
-- Assign (hanya bila grup ada):
--   developer       → semua action
--   tim-pengadaan   → baca + bast_submit + handover_submit
--   pemeriksa-bast  → baca + approve/reject + handover_inspect
--   vendor          → baca + bast_submit (own-data di service) + handover_submit
--   pengawas-teknis → baca + handover_inspect + finding_upsert
--   contract-owner  → baca
--   executive       → baca
--
-- Mencabut bast_submit / bast_approve / bast_reject dari modul kontrak
-- (fw_group_has_actions, fw_user_has_actions, fw_actions).
--
-- Relink md_tahap_module: tahap_kode = bast → contract-bast (bukan kontrak).
--
-- Idempoten: ON CONFLICT / UPDATE / DELETE aman diulang.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/279_insert_contract-bast_module.sql
-- Setelah sukses: restart API bila perlu, login ulang agar izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
    v_moved int := 0;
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
            'contract-bast',
            'ContractBast',
            'Berita Acara Serah Terima',
            'Pemeriksaan dan BAST penutupan maupun pelaksanaan kontrak.',
            '012;Contract Management;ti ti-clipboard-check/',
            'ti ti-clipboard-check',
            1,
            1,
            'tabpanel',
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
            ('contract-bast', 'data_list', 'data', 'list', 'Akses modul BAST', 0, NOW(), NOW()),
            ('contract-bast', 'bast_list', 'bast', 'list', 'Daftar BAST', 0, NOW(), NOW()),
            ('contract-bast', 'bast_get', 'bast', 'get', 'Detail BAST', 0, NOW(), NOW()),
            ('contract-bast', 'bast_submit', 'bast', 'submit', 'Ajukan BAST', 0, NOW(), NOW()),
            ('contract-bast', 'bast_approve', 'bast', 'approve', 'Setujui BAST', 1, NOW(), NOW()),
            ('contract-bast', 'bast_reject', 'bast', 'reject', 'Tolak BAST', 1, NOW(), NOW()),
            ('contract-bast', 'handover_submit', 'handover', 'submit', 'Ajukan serah terima (belum aktif)', 0, NOW(), NOW()),
            ('contract-bast', 'handover_inspect', 'handover', 'inspect', 'Inspeksi serah terima (belum aktif)', 1, NOW(), NOW()),
            ('contract-bast', 'finding_upsert', 'finding', 'upsert', 'Catat temuan pemeriksaan (belum aktif)', 0, NOW(), NOW())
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
            SELECT %L, 'contract-bast', NOW(), NOW()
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
        WHERE a.module_id = 'contract-bast'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── tim-pengadaan: baca + ajukan ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'tim-pengadaan', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-bast'
          AND a.action_id IN (
              'data_list', 'bast_list', 'bast_get', 'bast_submit', 'handover_submit'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── pemeriksa-bast: baca + putuskan ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'pemeriksa-bast', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-bast'
          AND a.action_id IN (
              'data_list', 'bast_list', 'bast_get', 'bast_approve', 'bast_reject', 'handover_inspect'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'pemeriksa-bast')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── vendor: baca + ajukan milik sendiri (filter di service) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-bast'
          AND a.action_id IN (
              'data_list', 'bast_list', 'bast_get', 'bast_submit', 'handover_submit'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── pengawas-teknis: baca + inspeksi/temuan (stub) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'pengawas-teknis', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'contract-bast'
          AND a.action_id IN (
              'data_list', 'bast_list', 'bast_get', 'handover_inspect', 'finding_upsert'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'pengawas-teknis')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── contract-owner + executive: baca ──
    FOREACH v_gid IN ARRAY ARRAY['contract-owner', 'executive']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'contract-bast'
              AND a.action_id IN ('data_list', 'bast_list', 'bast_get')
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    -- ── cabut aksi BAST dari modul kontrak ──
    IF to_regclass(format('%I.fw_user_has_actions', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$
            DELETE FROM %I.fw_user_has_actions
            WHERE module_id = 'kontrak'
              AND action_id IN ('bast_submit', 'bast_approve', 'bast_reject')
            $sql$,
            v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE module_id = 'kontrak'
          AND action_id IN ('bast_submit', 'bast_approve', 'bast_reject')
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_actions
        WHERE module_id = 'kontrak'
          AND action_id IN ('bast_submit', 'bast_approve', 'bast_reject')
        $sql$,
        v_schema
    );

    -- ── relink tahap BAST → contract-bast ──
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL
       AND to_regclass(format('%I.md_tahap', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$
            UPDATE %1$I.md_tahap_module AS x
            SET module_id = 'contract-bast', updated_at = NOW()
            FROM %1$I.md_tahap AS t
            WHERE x.tahap_id = t.tahap_id
              AND lower(t.tahap_kode) = 'bast'
              AND x.module_id = 'kontrak'
              AND NOT EXISTS (
                  SELECT 1
                  FROM %1$I.md_tahap_module AS y
                  WHERE y.tahap_id = x.tahap_id
                    AND y.module_id = 'contract-bast'
              )
            $sql$,
            v_schema
        );
        GET DIAGNOSTICS v_moved = ROW_COUNT;

        EXECUTE format(
            $sql$
            DELETE FROM %1$I.md_tahap_module AS x
            USING %1$I.md_tahap AS t
            WHERE x.tahap_id = t.tahap_id
              AND lower(t.tahap_kode) = 'bast'
              AND x.module_id = 'kontrak'
              AND EXISTS (
                  SELECT 1
                  FROM %1$I.md_tahap_module AS y
                  WHERE y.tahap_id = x.tahap_id
                    AND y.module_id = 'contract-bast'
              )
            $sql$,
            v_schema
        );

        EXECUTE format(
            $sql$
            INSERT INTO %1$I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
            SELECT t.tahap_id, 'contract-bast', NOW(), NOW()
            FROM %1$I.md_tahap AS t
            WHERE lower(t.tahap_kode) = 'bast'
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules AS m WHERE m.module_id = 'contract-bast')
              AND NOT EXISTS (
                  SELECT 1
                  FROM %1$I.md_tahap_module AS x
                  WHERE x.tahap_id = t.tahap_id
                    AND x.module_id = 'contract-bast'
              )
            $sql$,
            v_schema
        );
    END IF;

    RAISE NOTICE '279: modul contract-bast terdaftar di schema % (tautan tahap dipindah: %).', v_schema, v_moved;
END $$;
