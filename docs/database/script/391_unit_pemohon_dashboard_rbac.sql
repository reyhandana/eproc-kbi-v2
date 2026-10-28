-- =============================================================================
-- 391 — RBAC unit-pemohon: grant `dashboard`, cabut dashboard-permintaan & presentation
--
-- Perubahan:
--   1) Grant modul `dashboard` + action data_list & stats_summary ke unit-pemohon
--   2) Cabut grant modul/action `dashboard-permintaan` dari unit-pemohon
--   3) Cabut grant modul/action `presentation` (Penjelasan Sistem) dari unit-pemohon
--   4) first_load_module grup unit-pemohon → dashboard (menggantikan dashboard-permintaan)
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: INSERT ON CONFLICT DO NOTHING; DELETE idempotent.
-- Eksekusi manual setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/391_unit_pemohon_dashboard_rbac.sql
-- Setelah sukses: login ulang agar boot RBAC + first_load terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text := 'unit-pemohon';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    -- ── Grant modul beranda ke unit-pemohon ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT %L, 'dashboard', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_gid
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT %L, a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'dashboard'
          AND a.action_id IN ('data_list', 'stats_summary')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_gid, v_schema, v_schema, v_gid
    );

    -- ── Cabut dashboard-permintaan dari unit-pemohon ──
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE group_id = %L
          AND module_id = 'dashboard-permintaan'
        $sql$,
        v_schema, v_gid
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE group_id = %L
          AND module_id = 'dashboard-permintaan'
        $sql$,
        v_schema, v_gid
    );

    -- ── Cabut Penjelasan Sistem (presentation) dari unit-pemohon ──
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE group_id = %L
          AND module_id = 'presentation'
        $sql$,
        v_schema, v_gid
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE group_id = %L
          AND module_id = 'presentation'
        $sql$,
        v_schema, v_gid
    );

    -- ── First-load unit pemohon → beranda dashboard ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'dashboard'),
            updated_at = NOW()
        WHERE group_id = %L
        $sql$,
        v_schema, v_gid
    );

    RAISE NOTICE '391: unit-pemohon → dashboard; dashboard-permintaan & presentation dicabut (schema %).', v_schema;
END $$;
