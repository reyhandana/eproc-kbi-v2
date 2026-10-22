-- =============================================================================
-- 222 — Rename module_id procurement-request-edit → procurement-paket-edit
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Urutan: insert modul+action baru → pindah RBAC → hapus lama.
--   ./script/run-pg-sql.sh docs/database/script/222_rename_procurement-request-edit_to_procurement-paket-edit.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_old text := 'procurement-request-edit';
    v_new text := 'procurement-paket-edit';
    v_n int;
BEGIN
    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'fw_modules tidak ditemukan.';
    END IF;

    EXECUTE format('SELECT COUNT(*) FROM %I.fw_modules WHERE module_id = %L', v_schema, v_new) INTO v_n;
    IF v_n > 0 THEN
        EXECUTE format('SELECT COUNT(*) FROM %I.fw_modules WHERE module_id = %L', v_schema, v_old) INTO v_n;
        IF v_n = 0 THEN
            RAISE NOTICE '222: % sudah ada dan % hilang — selesai.', v_new, v_old;
            RETURN;
        END IF;
    END IF;

    -- 1) Modul baru (salin meta dari lama bila ada)
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_modules (
            module_id, module, name, description, icon, menu, active, onmenu, onview, sort_order, created_at, updated_at
        )
        SELECT
            %3$L,
            'ProcurementPaketEdit',
            COALESCE(NULLIF(trim(name), ''), 'Form Paket Pengadaan'),
            COALESCE(description, 'Form tab penuh pembentukan paket dari Purchase Request'),
            COALESCE(icon, 'pi pi-pencil'),
            menu, active, onmenu, onview, sort_order, now(), now()
        FROM %1$I.fw_modules
        WHERE module_id = %2$L
        ON CONFLICT (module_id) DO UPDATE SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            updated_at = now()
    $sql$, v_schema, v_old, v_new);

    -- Bila sumber tidak ada, buat minimal dari procurement-request
    EXECUTE format('SELECT COUNT(*) FROM %I.fw_modules WHERE module_id = %L', v_schema, v_new) INTO v_n;
    IF v_n = 0 THEN
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_modules (
                module_id, module, name, description, icon, menu, active, onmenu, onview, sort_order, created_at, updated_at
            )
            SELECT
                %2$L, 'ProcurementPaketEdit', 'Form Paket Pengadaan',
                'Form tab penuh pembentukan paket dari Purchase Request',
                COALESCE(icon, 'pi pi-pencil'), menu, 1, 0, 'panel', sort_order, now(), now()
            FROM %1$I.fw_modules WHERE module_id = 'procurement-request' LIMIT 1
            ON CONFLICT (module_id) DO NOTHING
        $sql$, v_schema, v_new);
    END IF;

    -- 2) Actions baru = salinan action lama
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (
            module_id, action_id, option, action, description, log, created_at, updated_at
        )
        SELECT
            %3$L, action_id, option, action, description, log, now(), now()
        FROM %1$I.fw_actions
        WHERE module_id = %2$L
        ON CONFLICT DO NOTHING
    $sql$, v_schema, v_old, v_new);

    -- 3) Pindah RBAC ke module_id baru
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at)
        SELECT group_id, %3$L, now()
        FROM %1$I.fw_group_has_modules
        WHERE module_id = %2$L
        ON CONFLICT DO NOTHING
    $sql$, v_schema, v_old, v_new);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at)
        SELECT group_id, %3$L, action_id, now()
        FROM %1$I.fw_group_has_actions
        WHERE module_id = %2$L
        ON CONFLICT DO NOTHING
    $sql$, v_schema, v_old, v_new);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at)
        SELECT 'developer', %2$L, now()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT DO NOTHING
    $sql$, v_schema, v_new);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at)
        SELECT 'developer', %2$L, a.action_id, now()
        FROM %1$I.fw_actions a
        WHERE a.module_id = %2$L
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT DO NOTHING
    $sql$, v_schema, v_new);

    -- 4) Hapus RBAC + action + modul lama
    EXECUTE format('DELETE FROM %I.fw_group_has_actions WHERE module_id = %L', v_schema, v_old);
    EXECUTE format('DELETE FROM %I.fw_group_has_modules WHERE module_id = %L', v_schema, v_old);
    IF to_regclass(format('%I.fw_user_has_actions', v_schema)) IS NOT NULL THEN
        EXECUTE format('DELETE FROM %I.fw_user_has_actions WHERE module_id = %L', v_schema, v_old);
    END IF;
    IF to_regclass(format('%I.fw_user_has_modules', v_schema)) IS NOT NULL THEN
        EXECUTE format('DELETE FROM %I.fw_user_has_modules WHERE module_id = %L', v_schema, v_old);
    END IF;
    EXECUTE format('DELETE FROM %I.fw_actions WHERE module_id = %L', v_schema, v_old);
    EXECUTE format('DELETE FROM %I.fw_modules WHERE module_id = %L', v_schema, v_old);

    RAISE NOTICE '222: selesai — modul aktif = %.', v_new;
END $$;
