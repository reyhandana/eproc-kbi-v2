-- =============================================================================
-- 434 — First-load beranda persona (`home-*`) + cabut dashboard dari unit-pemohon
--
-- Prasyarat (urutan eksekusi setelah konfirmasi user):
--   425_insert_home-unit-pemohon_module.sql
--   426_insert_home-approver_module.sql
--   429_insert_home-approver-pengadaan_module.sql
--   430_insert_home-legal_module.sql
--   431_insert_home-executive_module.sql
--   432_insert_home-developer_module.sql
--   433_insert_home-admin_module.sql
--   lalu skrip ini.
--
-- Perubahan:
--   1) Cabut grant modul/action `dashboard` dari grup `unit-pemohon` (skrip 391)
--   2) Timpa `fw_groups.meta.first_load_module` untuk tujuh persona home-*
--      (developer, admin-sistem, unit-pemohon, approver, approver-pengadaan,
--      legal, executive). tim-pengadaan + vendor tidak diubah.
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: DELETE tanpa baris = no-op; UPDATE menimpa first_load yang sudah ada.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit terpisah.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/434_home_persona_first_load.sql
-- Setelah sukses: login ulang agar boot RBAC + first_load terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_groups', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_groups tidak ditemukan.', v_schema;
    END IF;

    -- ── Cabut grant dashboard dari unit-pemohon (skrip 391) ──
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE group_id = 'unit-pemohon' AND module_id = 'dashboard'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE group_id = 'unit-pemohon' AND module_id = 'dashboard'
        $sql$,
        v_schema
    );

    -- ── First-load: timpa nilai lama persona ini (tim-pengadaan + vendor tidak disentuh) ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb)
                || jsonb_build_object('first_load_module', 'home-developer'),
            updated_at = NOW()
        WHERE group_id = 'developer'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb)
                || jsonb_build_object('first_load_module', 'home-admin'),
            updated_at = NOW()
        WHERE group_id = 'admin-sistem'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb)
                || jsonb_build_object('first_load_module', 'home-unit-pemohon'),
            updated_at = NOW()
        WHERE group_id = 'unit-pemohon'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb)
                || jsonb_build_object('first_load_module', 'home-approver'),
            updated_at = NOW()
        WHERE group_id = 'approver'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb)
                || jsonb_build_object('first_load_module', 'home-approver-pengadaan'),
            updated_at = NOW()
        WHERE group_id = 'approver-pengadaan'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb)
                || jsonb_build_object('first_load_module', 'home-legal'),
            updated_at = NOW()
        WHERE group_id = 'legal'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb)
                || jsonb_build_object('first_load_module', 'home-executive'),
            updated_at = NOW()
        WHERE group_id = 'executive'
        $sql$,
        v_schema
    );

    RAISE NOTICE '434: first_load home-* dipasang; grant dashboard unit-pemohon dicabut (schema %).', v_schema;
END $$;
