-- =============================================================================
-- 421 — Hapus grup RBAC keu, kepatuhan, penilai-vendor
--
-- RISIKO: hapus permanen grup + membership + grant modul/action.
-- User seed (agus, rina, rudi, nina, joko, maya) tidak dihapus;
-- keanggotaan grupnya dicabut.
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Dihapus:
--   • keu             (Keuangan pluggable)
--   • kepatuhan       (Kepatuhan pluggable)
--   • penilai-vendor  (Penilai Vendor)
--
-- Urutan: sessions → has_users → has_actions → has_modules → fw_groups
--
--   ./script/run-pg-sql.sh docs/database/script/421_delete_fw_groups_keu_kepatuhan_penilai-vendor.sql
-- Setelah sukses: login ulang / refresh boot.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_deleted int := 0;
    v_users int := 0;
    v_actions int := 0;
    v_modules int := 0;
    v_sessions int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %1$I.fw_sessions s
        SET group_id = '*', updated_at = COALESCE(s.updated_at, NOW())
        WHERE s.group_id IN ('keu', 'kepatuhan', 'penilai-vendor')
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_sessions = ROW_COUNT;

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_group_has_users
        WHERE group_id IN ('keu', 'kepatuhan', 'penilai-vendor')
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_users = ROW_COUNT;

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_group_has_actions
        WHERE group_id IN ('keu', 'kepatuhan', 'penilai-vendor')
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_actions = ROW_COUNT;

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_group_has_modules
        WHERE group_id IN ('keu', 'kepatuhan', 'penilai-vendor')
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_modules = ROW_COUNT;

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_groups
        WHERE group_id IN ('keu', 'kepatuhan', 'penilai-vendor')
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    RAISE NOTICE '421: schema % — hapus % grup; membership %; actions %; modules %; session %.',
        v_schema, v_deleted, v_users, v_actions, v_modules, v_sessions;
END $$;
