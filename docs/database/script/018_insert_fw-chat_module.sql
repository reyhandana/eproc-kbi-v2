-- =============================================================================
-- 018 — Registrasi modul fw-chat + RBAC (DM + group chat + realtime)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Prasyarat DDL: tabel fw_chat_* dari docs/database/fw26-postgres-structure.sql
-- Realtime chat: FW_REALTIME_ENABLED=true + SSE (apps/api/.env)
--
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE
-- Setelah eksekusi: restart API bila perlu, login ulang agar permission boot terbarui
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    -- ── fw_modules ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'fw-chat',
            'FwChat',
            'Chat',
            'Obrolan langsung antar pengguna dan saluran grup (fw_groups) — realtime via SSE.',
            '090;Message;pi pi-envelope|sv:info/',
            'ti ti-messages',
            1,
            1,
            'tabpanel',
            905,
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
            ('fw-chat', 'data_list', 'data', 'list', 'Daftar percakapan (DM + grup)', 0, NOW(), NOW()),
            ('fw-chat', 'data_messages', 'data', 'messages', 'Muat pesan dalam percakapan', 0, NOW(), NOW()),
            ('fw-chat', 'data_insert', 'data', 'insert', 'Kirim pesan chat', 1, NOW(), NOW()),
            ('fw-chat', 'data_read', 'data', 'read', 'Tandai pesan dibaca', 0, NOW(), NOW()),
            ('fw-chat', 'data_my_groups', 'data', 'my_groups', 'Picklist grup RBAC untuk saluran grup', 0, NOW(), NOW()),
            ('fw-chat', 'user_search', 'user', 'search', 'Cari pengguna untuk DM', 0, NOW(), NOW()),
            ('fw-chat', 'conversation_open_direct', 'conversation', 'open_direct', 'Buka / buat percakapan DM', 0, NOW(), NOW()),
            ('fw-chat', 'conversation_ensure_group', 'conversation', 'ensure_group', 'Buka / buat saluran grup fw_groups', 0, NOW(), NOW())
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

    -- ── fw_group_has_modules — developer ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'developer', 'fw-chat', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_schema
    );

    -- ── fw_group_has_actions — semua action untuk developer ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'fw-chat'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Modul fw-chat terdaftar di schema %.', v_schema;
END $$;
