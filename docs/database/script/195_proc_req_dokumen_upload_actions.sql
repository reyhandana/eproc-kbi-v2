-- 195 — Unggah berkas + CRUD dokumen ProcReq (procurement-request-edit)

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_mod text := 'procurement-request-edit';
    v_gid text;
    v_has_mod int;
    v_action text;
BEGIN
    v_has_mod := NULL;
    EXECUTE format($sql$ SELECT 1 FROM %I.fw_modules WHERE module_id = %L $sql$, v_schema, v_mod) INTO v_has_mod;
    IF v_has_mod IS NULL THEN
        RAISE NOTICE '195: modul % tidak ada, lewati.', v_mod;
        RETURN;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (%L, 'proc_req_file_upload', 'proc_req', 'file_upload', 'Unggah berkas dokumen pengadaan ProcReq', 1, NOW(), NOW()),
            (%L, 'proc_req_dokumen_insert', 'proc_req_dokumen', 'insert', 'Tambah dokumen pengadaan ProcReq', 1, NOW(), NOW()),
            (%L, 'proc_req_dokumen_delete', 'proc_req_dokumen', 'delete', 'Hapus dokumen pengadaan ProcReq', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
        $sql$,
        v_schema, v_mod, v_mod, v_mod
    );

    FOREACH v_gid IN ARRAY ARRAY['developer', 'unit-pemohon', 'tim-pengadaan']
    LOOP
        FOREACH v_action IN ARRAY ARRAY['proc_req_file_upload', 'proc_req_dokumen_insert', 'proc_req_dokumen_delete']
        LOOP
            EXECUTE format(
                $sql$
                INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %L, %L, %L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                  AND EXISTS (SELECT 1 FROM %I.fw_actions WHERE module_id = %L AND action_id = %L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
                $sql$,
                v_schema, v_gid, v_mod, v_action, v_schema, v_gid, v_schema, v_mod, v_action
            );
        END LOOP;
    END LOOP;

    RAISE NOTICE '195: proc_req dokumen upload actions siap (schema %).', v_schema;
END $$;
