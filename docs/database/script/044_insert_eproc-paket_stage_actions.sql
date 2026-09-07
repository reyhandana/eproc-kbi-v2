-- =============================================================================
-- 044 — RBAC stage actions granular eproc-paket (Plan 09 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Pola action_id: stage_{tahap_kode}_{open|submit|close|summary}
--   option = stage, action = open|submit|close|summary
--   log = 1 pada close; 0 selainnya
--
-- Kode tahap MVP (selaras seed FSD-4.2 di 030, underscore — bukan kebab):
--   aanwijzing, e_bidding, evaluasi_teknis, klarifikasi_negosiasi,
--   penetapan_pemenang, po_spk, agreement, bast
--
-- Assign:
--   developer       → semua stage_* (semua fw_actions eproc-paket)
--   tim-pengadaan   → semua stage_* delapan kode
--   pemeriksa-bast  → stage_bast_open|submit|close|summary
--
-- Prasyarat: 043 (modul eproc-paket)
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_code text;
    v_act text;
    v_log int;
    v_desc text;
    v_cnt int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format(
        'SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L',
        v_schema, 'eproc-paket'
    ) INTO v_cnt;

    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Modul eproc-paket belum terdaftar. Jalankan skrip 043 terlebih dahulu.';
    END IF;

    FOREACH v_code IN ARRAY ARRAY[
        'aanwijzing',
        'e_bidding',
        'evaluasi_teknis',
        'klarifikasi_negosiasi',
        'penetapan_pemenang',
        'po_spk',
        'agreement',
        'bast'
    ]
    LOOP
        FOREACH v_act IN ARRAY ARRAY['open', 'submit', 'close', 'summary']
        LOOP
            v_log := CASE WHEN v_act = 'close' THEN 1 ELSE 0 END;
            v_desc := CASE v_act
                WHEN 'open' THEN format('Buka tahap %s', v_code)
                WHEN 'submit' THEN format('Submit data tahap %s', v_code)
                WHEN 'close' THEN format('Tutup tahap %s', v_code)
                ELSE format('Ringkasan tahap %s', v_code)
            END;

            EXECUTE format(
                $sql$
                INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
                VALUES (
                    'eproc-paket',
                    %L,
                    'stage',
                    %L,
                    %L,
                    %s,
                    NOW(),
                    NOW()
                )
                ON CONFLICT (module_id, action_id) DO UPDATE
                SET
                    "option" = EXCLUDED."option",
                    action = EXCLUDED.action,
                    description = EXCLUDED.description,
                    log = EXCLUDED.log,
                    updated_at = NOW()
                $sql$,
                v_schema,
                'stage_' || v_code || '_' || v_act,
                v_act,
                v_desc,
                v_log
            );
        END LOOP;
    END LOOP;

    -- ── developer: semua action eproc-paket (inti + stage) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-paket'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── tim-pengadaan: semua stage_* delapan kode ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'tim-pengadaan', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-paket'
          AND a.action_id LIKE 'stage\_%%' ESCAPE '\'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    -- ── pemeriksa-bast: stage_bast_* ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'pemeriksa-bast', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'eproc-paket'
          AND a.action_id IN (
              'stage_bast_open',
              'stage_bast_submit',
              'stage_bast_close',
              'stage_bast_summary'
          )
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'pemeriksa-bast')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Stage actions eproc-paket terdaftar di schema %.', v_schema;
END $$;
