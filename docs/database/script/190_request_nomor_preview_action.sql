-- =============================================================================
-- 190 — Action request_nomor_preview (modul request + request-edit)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: modul request / request-edit terdaftar
--
-- Eksekusi manual user:
--   ./script/run-pg-sql.sh docs/database/script/190_request_nomor_preview_action.sql
-- Setelah eksekusi: login ulang agar permission boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mod text;
    v_gid text;
    v_has_mod int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    FOREACH v_mod IN ARRAY ARRAY['request', 'request-edit']
    LOOP
        v_has_mod := NULL;
        EXECUTE format(
            $sql$ SELECT 1 FROM %I.fw_modules WHERE module_id = %L $sql$,
            v_schema, v_mod
        ) INTO v_has_mod;
        IF v_has_mod IS NULL THEN
            CONTINUE;
        END IF;

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            SELECT %L, 'request_nomor_preview', 'request', 'nomor_preview',
                   'Preview nomor PR berikutnya (indikatif, tanpa lock)', 0, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = %L)
            ON CONFLICT (module_id, action_id) DO UPDATE
            SET "option" = EXCLUDED."option", action = EXCLUDED.action,
                description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
            $sql$,
            v_schema, v_mod, v_schema, v_mod
        );

        FOREACH v_gid IN ARRAY ARRAY['developer', 'unit-pemohon', 'tim-pengadaan']
        LOOP
            EXECUTE format(
                $sql$
                INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %L, %L, 'request_nomor_preview', NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                  AND EXISTS (
                      SELECT 1 FROM %I.fw_actions
                      WHERE module_id = %L AND action_id = 'request_nomor_preview'
                  )
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
                $sql$,
                v_schema, v_gid, v_mod, v_schema, v_gid, v_schema, v_mod
            );
        END LOOP;
    END LOOP;

    RAISE NOTICE '190: request_nomor_preview siap di schema %.', v_schema;
END $$;
