-- =============================================================================
-- 027 — fw-chat: bintang pesan (per user) + action star/forward
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default dev: fw26v2)
-- Prasyarat: tabel fw_chat_* baseline + skrip grup 023–026
-- Idempoten: IF NOT EXISTS / ON CONFLICT DO NOTHING
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'
    );
    v_seq text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_chat_message', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_chat_message tidak ditemukan.', v_schema;
    END IF;

    -- ── Tabel star per user × pesan ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.fw_chat_message_star (
            message_id int8 NOT NULL,
            user_id varchar(50) NOT NULL,
            starred_at timestamptz NULL,
            CONSTRAINT pk_fw_chat_message_star PRIMARY KEY (message_id, user_id)
        )
        $sql$,
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_fw_chat_message_star_message'
          AND conrelid = to_regclass(format('%I.fw_chat_message_star', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_message_star
                ADD CONSTRAINT fk_fw_chat_message_star_message
                FOREIGN KEY (message_id) REFERENCES %I.fw_chat_message (id)
                ON DELETE CASCADE ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_fw_chat_message_star_user'
          AND conrelid = to_regclass(format('%I.fw_chat_message_star', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_message_star
                ADD CONSTRAINT fk_fw_chat_message_star_user
                FOREIGN KEY (user_id) REFERENCES %I.fw_users (user_id)
                ON DELETE CASCADE ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_fw_chat_message_star_user
            ON %I.fw_chat_message_star (user_id, starred_at DESC)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        COMMENT ON TABLE %I.fw_chat_message_star IS
            'Pesan chat di-star per pengguna (privat, seperti WhatsApp)'
        $sql$,
        v_schema
    );

    -- ── Action RBAC ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('fw-chat', 'data_star', 'data', 'star', 'Tandai/hapus bintang pada pesan chat', 0, NOW(), NOW()),
            ('fw-chat', 'data_forward', 'data', 'forward', 'Teruskan pesan ke percakapan lain', 1, NOW(), NOW())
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

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'fw-chat'
          AND a.action_id IN ('data_star', 'data_forward')
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT DISTINCT gha.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_group_has_actions gha
        CROSS JOIN %I.fw_actions a
        WHERE gha.module_id = 'fw-chat'
          AND gha.action_id = 'data_insert'
          AND a.module_id = 'fw-chat'
          AND a.action_id IN ('data_star', 'data_forward')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'fw_chat_message_star + action star/forward terdaftar di schema %.', v_schema;
END $$;
