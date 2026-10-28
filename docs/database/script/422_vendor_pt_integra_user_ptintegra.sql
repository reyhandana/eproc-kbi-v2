-- =============================================================================
-- 422 — Akun vendor PT INTEGRA (ptintegra), lepas said, persona fw-demo
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env  (127.0.0.1)
--   database : DB_DATABASE di apps/api/.env (integra_app)
--   schema   : DB_PG_SCHEMA (eproc)
--
-- Password akun ptintegra: eproc2026
--
--   ./script/run-pg-sql.sh docs/database/script/422_vendor_pt_integra_user_ptintegra.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_password text := '$2b$10$gvTnIXTpzAbSdInLL4ua9O.8NaJOeIAJbLpNt1Tc/d6VHGOXODt7a';
    v_vendor_id uuid := '111ef38e-828f-4637-be2c-783d65775342';
    v_tenant_id uuid := 'a19e0000-0000-4000-8000-000000000001';
    v_said_user_id text := 'oWkSs9OModB4638dV3RMXGShHRUHLc7yG9GRo0hw';
    v_new_user_id text := substr(md5('422-ptintegra-a') || md5('422-ptintegra-b'), 1, 40);
    v_actor text;
    v_sort int;
    v_unlink int := 0;
    v_revoke int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF NOT EXISTS (SELECT 1 FROM vendor WHERE vendor_id = v_vendor_id) THEN
        RAISE EXCEPTION 'Vendor PT INTEGRA (%) tidak ditemukan.', v_vendor_id;
    END IF;

    SELECT user_id INTO v_actor
      FROM fw_users
     ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
     LIMIT 1;

    -- ── Akun ptintegra ──
    INSERT INTO fw_users (
        user_id, username, password, nama, email,
        active, isadmin, meta, param10, created_at, updated_at
    )
    SELECT
        v_new_user_id,
        'ptintegra',
        v_password,
        'PIC PT Integra',
        'ptintegra@eproc.local',
        1,
        0,
        json_build_object('seed', '422', 'group_id', 'vendor'),
        'dashboard',
        NOW(),
        NOW()
    WHERE NOT EXISTS (
        SELECT 1 FROM fw_users WHERE lower(username) = 'ptintegra'
    );

    SELECT user_id INTO v_new_user_id FROM fw_users WHERE lower(username) = 'ptintegra';

    UPDATE fw_users
       SET password = v_password,
           nama = 'PIC PT Integra',
           email = COALESCE(NULLIF(trim(email), ''), 'ptintegra@eproc.local'),
           active = 1,
           updated_at = NOW()
     WHERE user_id = v_new_user_id;

    INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
    SELECT 'vendor', v_new_user_id, NOW(), NOW()
     WHERE EXISTS (SELECT 1 FROM fw_groups WHERE group_id = 'vendor')
       AND NOT EXISTS (
           SELECT 1 FROM fw_group_has_users
            WHERE group_id = 'vendor' AND user_id = v_new_user_id
       );

    -- ── Lepas said dari vendor (tautan + grup vendor) ──
    DELETE FROM vendor_user vu
     WHERE vu.user_id = v_said_user_id;
    GET DIAGNOSTICS v_unlink = ROW_COUNT;

    DELETE FROM fw_group_has_users g
     WHERE g.user_id = v_said_user_id
       AND g.group_id = 'vendor';
    GET DIAGNOSTICS v_revoke = ROW_COUNT;

    -- ── Pasangkan ptintegra → PT INTEGRA (PIC utama) ──
    UPDATE vendor_user
       SET vendor_user_utama = false,
           updated_at = NOW(),
           updated_by = COALESCE(v_actor, v_new_user_id)
     WHERE vendor_id = v_vendor_id
       AND user_id <> v_new_user_id;

    INSERT INTO vendor_user (
        vendor_user_id,
        tenant_id,
        vendor_id,
        user_id,
        vendor_user_peran,
        vendor_user_utama,
        created_by,
        updated_by,
        created_at,
        updated_at
    )
    SELECT
        gen_random_uuid(),
        v_tenant_id,
        v_vendor_id,
        v_new_user_id,
        'pic',
        true,
        COALESCE(v_actor, v_new_user_id),
        COALESCE(v_actor, v_new_user_id),
        NOW(),
        NOW()
    WHERE NOT EXISTS (
        SELECT 1 FROM vendor_user
         WHERE vendor_id = v_vendor_id AND user_id = v_new_user_id
    );

    UPDATE vendor_user
       SET vendor_user_peran = 'pic',
           vendor_user_utama = true,
           updated_by = COALESCE(v_actor, v_new_user_id),
           updated_at = NOW()
     WHERE vendor_id = v_vendor_id
       AND user_id = v_new_user_id;

    -- ── Daftar persona modul fw-demo ──
    IF to_regclass(format('%I.fw_demo_persona', v_schema)) IS NOT NULL THEN
        SELECT COALESCE(MAX(sort_order), 0) + 10 INTO v_sort FROM fw_demo_persona;

        INSERT INTO fw_demo_persona (user_id, label, sort_order, active, created_by, updated_by)
        SELECT
            v_new_user_id,
            'PIC Vendor PT Integra',
            v_sort,
            1,
            COALESCE(v_actor, v_new_user_id),
            COALESCE(v_actor, v_new_user_id)
        WHERE NOT EXISTS (
            SELECT 1 FROM fw_demo_persona WHERE user_id = v_new_user_id
        );

        UPDATE fw_demo_persona
           SET label = 'PIC Vendor PT Integra',
               active = 1,
               sort_order = COALESCE(sort_order, v_sort),
               updated_by = COALESCE(v_actor, v_new_user_id),
               updated_at = NOW()
         WHERE user_id = v_new_user_id;
    END IF;

    RAISE NOTICE '422: user ptintegra=%; unlink vendor_user said=%; revoke grup vendor said=%; vendor PT INTEGRA=%; password=eproc2026.',
        v_new_user_id, v_unlink, v_revoke, v_vendor_id;
END $$;
