-- =============================================================================
-- 345 — RBAC grup vendor: tambah section Komunikasi (baca + inbox)
--
-- Melengkapi 344 (Portal Vendor + helpdesk-view).
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Ditambahkan (menu 012;Komunikasi;…):
--   inbox, berita-view
--   (helpdesk-view sudah di 344)
-- Tidak ditambahkan: helpdesk (staf), berita (daftar pengelola), berita-entry (tulis)
--
-- Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/345_rbac_vendor_tambah_komunikasi.sql
-- Setelah sukses: login ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_has_vendor int := 0;
    v_added_mod bigint := 0;
    v_added_act bigint := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        'SELECT COUNT(*)::int FROM %I.fw_groups WHERE group_id = ''vendor''',
        v_schema
    ) INTO v_has_vendor;

    IF v_has_vendor < 1 THEN
        RAISE EXCEPTION 'Grup vendor tidak ada di schema %.', v_schema;
    END IF;

    CREATE TEMP TABLE tmp_vendor_komunikasi (
        module_id varchar(80) PRIMARY KEY
    ) ON COMMIT DROP;

    EXECUTE format(
        $sql$
        INSERT INTO tmp_vendor_komunikasi (module_id)
        SELECT m.module_id
        FROM %I.fw_modules m
        WHERE m.active = 1
          AND m.menu LIKE '012;Komunikasi;%%'
          AND m.module_id NOT IN ('helpdesk', 'berita', 'berita-entry')
        ON CONFLICT DO NOTHING
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        WITH i AS (
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT 'vendor', a.module_id, NOW(), NOW()
            FROM tmp_vendor_komunikasi a
            ON CONFLICT (group_id, module_id) DO NOTHING
            RETURNING 1
        )
        SELECT COUNT(*)::bigint FROM i
        $sql$,
        v_schema
    ) INTO v_added_mod;

    EXECUTE format(
        $sql$
        WITH i AS (
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT 'vendor', act.module_id, act.action_id, NOW(), NOW()
            FROM %I.fw_actions act
            WHERE act.module_id IN (SELECT module_id FROM tmp_vendor_komunikasi)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            RETURNING 1
        )
        SELECT COUNT(*)::bigint FROM i
        $sql$,
        v_schema, v_schema
    ) INTO v_added_act;

    RAISE NOTICE
        '345: vendor + Komunikasi (tanpa helpdesk staf / berita-entry) | added modules=% actions=% | schema=%',
        v_added_mod, v_added_act, v_schema;
END $$;
