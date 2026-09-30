-- =============================================================================
-- 133 — Selaraskan action picklist RUP: request_plan_item_picklist
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 041/080 + 116 (modul request / request-edit)
--
-- Latar: Vue memanggil option/action request + plan_item_picklist
--   → action_id request_plan_item_picklist. Registrasi lama
--   usulan_rencana_item_picklist; skrip 116 hanya mengganti prefiks usulan_ →
--   request_ (dan gagal bila action_id sudah dipakai modul lain), sehingga
--   authorize 403 dan Select RUP kosong.
--
-- Idempoten: rename bila action lama ada; INSERT bila belum ada.
-- Grup: developer, unit-pemohon, approver, keu, kepatuhan, tim-pengadaan
--
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/133_rename_request_plan_item_picklist.sql
-- Setelah eksekusi: login ulang agar permission boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_mod text;
    v_gid text;
    v_old text;
    v_has_mod int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    FOREACH v_mod IN ARRAY ARRAY['request', 'request-edit']
    LOOP
        -- Lewati bila modul belum terdaftar.
        v_has_mod := NULL;
        EXECUTE format(
            $sql$ SELECT 1 FROM %I.fw_modules WHERE module_id = %L $sql$,
            v_schema, v_mod
        ) INTO v_has_mod;
        IF v_has_mod IS NULL THEN
            CONTINUE;
        END IF;

        -- Rename action lama per modul (PK = module_id + action_id; CASCADE ke group_has_*).
        FOREACH v_old IN ARRAY ARRAY['usulan_rencana_item_picklist', 'request_rencana_item_picklist']
        LOOP
            EXECUTE format(
                $sql$
                UPDATE %I.fw_actions
                SET action_id = 'request_plan_item_picklist',
                    "option" = 'request',
                    action = 'plan_item_picklist',
                    description = 'Picklist paket RUP berstatus disetujui',
                    updated_at = NOW()
                WHERE module_id = %L
                  AND action_id = %L
                  AND NOT EXISTS (
                      SELECT 1 FROM %I.fw_actions
                      WHERE module_id = %L AND action_id = 'request_plan_item_picklist'
                  )
                $sql$,
                v_schema, v_mod, v_old, v_schema, v_mod
            );
        END LOOP;

        -- Insert atau rapikan option/action bila action baru sudah ada.
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            SELECT %L, 'request_plan_item_picklist', 'request', 'plan_item_picklist',
                   'Picklist paket RUP berstatus disetujui', 0, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = %L)
            ON CONFLICT (module_id, action_id) DO UPDATE
            SET "option" = EXCLUDED."option", action = EXCLUDED.action,
                description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
            $sql$,
            v_schema, v_mod, v_schema, v_mod
        );

        FOREACH v_gid IN ARRAY ARRAY['developer', 'unit-pemohon', 'approver', 'keu', 'kepatuhan', 'tim-pengadaan']
        LOOP
            EXECUTE format(
                $sql$
                INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %L, %L, 'request_plan_item_picklist', NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                  AND EXISTS (
                      SELECT 1 FROM %I.fw_actions
                      WHERE module_id = %L AND action_id = 'request_plan_item_picklist'
                  )
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
                $sql$,
                v_schema, v_gid, v_mod, v_schema, v_gid, v_schema, v_mod
            );
        END LOOP;
    END LOOP;

    RAISE NOTICE '133: request_plan_item_picklist siap di schema %.', v_schema;
END $$;
