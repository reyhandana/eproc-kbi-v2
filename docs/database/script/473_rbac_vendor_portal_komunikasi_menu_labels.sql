-- =============================================================================
-- 473 — RBAC grup vendor: allowlist menu by label + modul di luar section portal
--
-- Menggantikan pola prefix lama 012/015 di 344–345 setelah skrip 472.
-- Section: Portal Vendor, Katalog Vendor, Komunikasi (tanpa helpdesk staf / berita-entry / berita).
-- Eksplisit: vendor-dashboard (Beranda), fw-my-profile, fw-notifikasi, vendor-bidding-edit (351).
--
-- Target PostgreSQL — schema: DB_PG_SCHEMA (apps/api/.env)
--   ./script/run-pg-sql.sh docs/database/script/473_rbac_vendor_portal_komunikasi_menu_labels.sql
-- Setelah sukses: login ulang.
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
                m.menu LIKE '%%;Portal Vendor;%%'
             OR m.menu LIKE '%%;Katalog Vendor;%%'
             OR (
                    m.menu LIKE '%%;Komunikasi;%%'
                AND m.module_id NOT IN ('helpdesk', 'berita-entry', 'berita')
             )
             OR m.module_id IN (
                'vendor-dashboard',
                'fw-my-profile',
                'fw-notifikasi',
                'vendor-bidding-edit'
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

    RAISE NOTICE
        '473: vendor allowlist portal/katalog/komunikasi + beranda/framework | removed modules=% actions=% | ensured modules=% actions=% | schema=%',
        v_removed_mod, v_removed_act, v_added_mod, v_added_act, v_schema;
END $$;
