-- 193 — Action request_file_upload (request + request-edit)

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_mod text;
    v_gid text;
    v_has_mod int;
BEGIN
    FOREACH v_mod IN ARRAY ARRAY['request', 'request-edit']
    LOOP
        v_has_mod := NULL;
        EXECUTE format($sql$ SELECT 1 FROM %I.fw_modules WHERE module_id = %L $sql$, v_schema, v_mod) INTO v_has_mod;
        IF v_has_mod IS NULL THEN CONTINUE; END IF;

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            SELECT %L, 'request_file_upload', 'request', 'file_upload', 'Unggah berkas dokumen pendukung PR', 1, NOW(), NOW()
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
                SELECT %L, %L, 'request_file_upload', NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                  AND EXISTS (SELECT 1 FROM %I.fw_actions WHERE module_id = %L AND action_id = 'request_file_upload')
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
                $sql$,
                v_schema, v_gid, v_mod, v_schema, v_gid, v_schema, v_mod
            );
        END LOOP;
    END LOOP;
    RAISE NOTICE '193: request_file_upload siap (schema %).', v_schema;
END $$;
