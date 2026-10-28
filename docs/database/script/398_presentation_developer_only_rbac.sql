-- =============================================================================
-- 398 — RBAC presentation (Penjelasan Sistem): hanya grup developer
--
-- Perubahan:
--   1) Pastikan developer punya grant modul + action data_list
--   2) Cabut grant presentation dari semua grup selain developer
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: INSERT ON CONFLICT DO NOTHING; DELETE idempotent.
-- Eksekusi manual setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/398_presentation_developer_only_rbac.sql
-- Setelah sukses: login ulang agar menu dan izin boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text := 'developer';
    v_mid text := 'presentation';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    -- ── Grant penuh ke developer ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, %L, NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_mid, v_schema, v_gid
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT %L, a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = %L
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_mid, v_schema, v_gid
    );

    -- ── Cabut dari grup lain ──
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE module_id = %L
          AND group_id <> %L
        $sql$,
        v_schema, v_mid, v_gid
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE module_id = %L
          AND group_id <> %L
        $sql$,
        v_schema, v_mid, v_gid
    );

    RAISE NOTICE '398: presentation — hanya developer (schema %).', v_schema;
END $$;
