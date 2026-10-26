-- =============================================================================
-- 343 — Seed user demo + registrasi modul fw-demo (section Developer)
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- User demo: username=demo, password=demoeproc2026, TANPA grup/RBAC.
-- Modul fw-demo: grant penuh hanya ke grup developer.
--
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/343_seed_fw_demo_user_and_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    -- bcrypt hash untuk plaintext demoeproc2026 (cost 10)
    v_demo_password text := '$2b$10$R7j/hmaTcBeoz/lWszy84uB8.N2KmkIIKcUZx4.5sitF8fQOJanF.';
    v_demo_user_id text := 'fwdemouser00000000000000000000000001';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    -- ── fw_users: akun demo tanpa otoritas ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_users (
            user_id, username, password, nama, email,
            active, isadmin, param10, created_at, updated_at
        )
        SELECT
            %L, 'demo', %L, 'Akun Demo', 'demo@localhost',
            1, 0, 'dashboard', NOW(), NOW()
        WHERE NOT EXISTS (
            SELECT 1 FROM %I.fw_users WHERE username = 'demo'
        )
          AND NOT EXISTS (
            SELECT 1 FROM %I.fw_users WHERE user_id = %L
        )
        $sql$,
        v_schema,
        v_demo_user_id,
        v_demo_password,
        v_schema,
        v_schema,
        v_demo_user_id
    );

    -- Samakan password bila user demo sudah ada (reset ke demoeproc2026).
    EXECUTE format(
        $sql$
        UPDATE %I.fw_users
        SET password = %L,
            nama = COALESCE(NULLIF(trim(nama), ''), 'Akun Demo'),
            active = 1,
            isadmin = 0,
            updated_at = NOW()
        WHERE username = 'demo'
        $sql$,
        v_schema,
        v_demo_password
    );

    -- Pastikan tidak punya grup (tanpa otoritas).
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_users
        WHERE user_id IN (SELECT user_id FROM %I.fw_users WHERE username = 'demo')
        $sql$,
        v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_user_has_actions
        WHERE user_id IN (SELECT user_id FROM %I.fw_users WHERE username = 'demo')
        $sql$,
        v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_user_has_modules
        WHERE user_id IN (SELECT user_id FROM %I.fw_users WHERE username = 'demo')
        $sql$,
        v_schema, v_schema
    );

    -- ── fw_modules: fw-demo di section Developer ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'fw-demo',
            'FwDemo',
            'Pengaturan Demo',
            'Daftar user persona untuk mode demo impersonation.',
            '878;Developer;pi pi-th-large|#df0c41/',
            'ti ti-user-scan',
            1,
            1,
            'tabpanel',
            80,
            NULL,
            NOW(),
            NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = EXCLUDED.active,
            onmenu = EXCLUDED.onmenu,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── fw_actions ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('fw-demo', 'data_list', 'data', 'list', 'Akses modul pengaturan demo', 0, NOW(), NOW()),
            ('fw-demo', 'persona_list', 'persona', 'list', 'Daftar persona demo', 0, NOW(), NOW()),
            ('fw-demo', 'persona_insert', 'persona', 'insert', 'Tambah persona demo', 1, NOW(), NOW()),
            ('fw-demo', 'persona_update', 'persona', 'update', 'Ubah persona demo', 1, NOW(), NOW()),
            ('fw-demo', 'persona_delete', 'persona', 'delete', 'Hapus persona demo', 1, NOW(), NOW()),
            ('fw-demo', 'user_picklist', 'user', 'picklist', 'Picklist user untuk persona', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── RBAC developer ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'developer', 'fw-demo', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'fw-demo'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE '343: user demo + modul fw-demo terdaftar di schema %.', v_schema;
END $$;
