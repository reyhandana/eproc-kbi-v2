-- =============================================================================
-- 344 — RBAC grup vendor: hanya Portal Vendor + helpdesk penyedia
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Allowlist:
--   1) Semua modul menu '015;Portal Vendor;…' (termasuk onmenu=0)
--   2) Komunikasi penyedia: menu '012;Komunikasi;…' kecuali helpdesk (staf) & berita-entry
--      (helpdesk-view, inbox, berita, berita-view — lihat juga 345)
--
-- Tidak termasuk: helpdesk (antrian staf), berita-entry, kontrak, stage, tender, dll.
-- Idempoten. Setelah sukses: login ulang agar boot menu/permission terbarui.
--   ./script/run-pg-sql.sh docs/database/script/344_rbac_vendor_hanya_portal_vendor_helpdesk.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_has_vendor int := 0;
    v_removed_mod bigint := 0;
    v_removed_act bigint := 0;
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

    CREATE TEMP TABLE tmp_vendor_allow (
        module_id varchar(80) PRIMARY KEY
    ) ON COMMIT DROP;

    EXECUTE format(
        $sql$
        INSERT INTO tmp_vendor_allow (module_id)
        SELECT m.module_id
        FROM %I.fw_modules m
        WHERE m.active = 1
          AND (
                m.menu LIKE '015;Portal Vendor;%%'
             OR (
                    m.menu LIKE '012;Komunikasi;%%'
                AND m.module_id NOT IN ('helpdesk', 'berita-entry')
             )
          )
        ON CONFLICT DO NOTHING
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        WITH d AS (
            DELETE FROM %I.fw_group_has_actions
            WHERE group_id = 'vendor'
              AND module_id NOT IN (SELECT module_id FROM tmp_vendor_allow)
            RETURNING 1
        )
        SELECT COUNT(*)::bigint FROM d
        $sql$,
        v_schema
    ) INTO v_removed_act;

    EXECUTE format(
        $sql$
        WITH d AS (
            DELETE FROM %I.fw_group_has_modules
            WHERE group_id = 'vendor'
              AND module_id NOT IN (SELECT module_id FROM tmp_vendor_allow)
            RETURNING 1
        )
        SELECT COUNT(*)::bigint FROM d
        $sql$,
        v_schema
    ) INTO v_removed_mod;

    EXECUTE format(
        $sql$
        WITH i AS (
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT 'vendor', a.module_id, NOW(), NOW()
            FROM tmp_vendor_allow a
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
            WHERE act.module_id IN (SELECT module_id FROM tmp_vendor_allow)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            RETURNING 1
        )
        SELECT COUNT(*)::bigint FROM i
        $sql$,
        v_schema, v_schema
    ) INTO v_added_act;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'vendor-dashboard'),
            updated_at = NOW()
        WHERE group_id = 'vendor'
        $sql$,
        v_schema
    );

    RAISE NOTICE
        '344: vendor → Portal Vendor + helpdesk-view | removed modules=% actions=% | ensured modules=% actions=% | schema=%',
        v_removed_mod, v_removed_act, v_added_mod, v_added_act, v_schema;
END $$;
