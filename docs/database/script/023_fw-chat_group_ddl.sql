-- =============================================================================
-- 023 — fw-chat: grup mandiri (fw_chat_group, fw_chat_group_invite, left_at)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Prasyarat: tabel fw_chat_* dari docs/database/fw26-postgres-structure.sql
-- Langkah berikutnya: 024 (drop fw_group_id) → 025 (RBAC action baru)
--
-- Idempoten: IF NOT EXISTS / cek pg_type / cek constraint sebelum ADD
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_seq_group text;
    v_seq_invite text;
BEGIN
    v_seq_group := format('%I.fw_chat_group_id_seq', v_schema);
    v_seq_invite := format('%I.fw_chat_group_invite_id_seq', v_schema);
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_chat_conversation', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_chat_conversation tidak ditemukan. Restore DDL fw_chat_* terlebih dahulu.', v_schema;
    END IF;

    -- ── Enum status undangan grup ──
    IF NOT EXISTS (
        SELECT 1
        FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = v_schema
          AND t.typname = 'fw_chat_group_invite_status'
    ) THEN
        EXECUTE format(
            $sql$
            CREATE TYPE %I.fw_chat_group_invite_status AS ENUM (
                'pending',
                'accepted',
                'declined',
                'cancelled'
            )
            $sql$,
            v_schema
        );
    END IF;

    -- ── Sequence fw_chat_group ──
    EXECUTE format(
        $sql$
        CREATE SEQUENCE IF NOT EXISTS %I.fw_chat_group_id_seq
            INCREMENT 1
            MINVALUE 1
            MAXVALUE 9223372036854775807
            START 1
            CACHE 1
        $sql$,
        v_schema
    );

    -- ── Tabel profil grup (1:1 dengan fw_chat_conversation bila kind=group) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.fw_chat_group (
            id int8 NOT NULL DEFAULT nextval(%L::regclass),
            conversation_id int8 NOT NULL,
            name varchar(255) NOT NULL,
            avatar varchar(1024) NULL,
            description text NULL,
            created_by varchar(50) NULL,
            meta json NULL,
            created_at timestamptz NULL,
            updated_at timestamptz NULL
        )
        $sql$,
        v_schema, v_seq_group
    );

    -- Default sequence ownership (aman dijalankan ulang)
    EXECUTE format(
        $sql$
        ALTER SEQUENCE %I.fw_chat_group_id_seq OWNED BY %I.fw_chat_group.id
        $sql$,
        v_schema, v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'pk_fw_chat_group'
          AND conrelid = to_regclass(format('%I.fw_chat_group', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_group
                ADD CONSTRAINT pk_fw_chat_group PRIMARY KEY (id)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'uk_fw_chat_group_conversation_id'
          AND conrelid = to_regclass(format('%I.fw_chat_group', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_group
                ADD CONSTRAINT uk_fw_chat_group_conversation_id UNIQUE (conversation_id)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_fw_chat_group_conversation'
          AND conrelid = to_regclass(format('%I.fw_chat_group', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_group
                ADD CONSTRAINT fk_fw_chat_group_conversation
                FOREIGN KEY (conversation_id)
                REFERENCES %I.fw_chat_conversation (id)
                ON DELETE CASCADE
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_fw_chat_group_created_by'
          AND conrelid = to_regclass(format('%I.fw_chat_group', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_group
                ADD CONSTRAINT fk_fw_chat_group_created_by
                FOREIGN KEY (created_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE SET NULL
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_fw_chat_group_created_by
            ON %I.fw_chat_group (created_by)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        COMMENT ON TABLE %I.fw_chat_group IS
            'Profil grup chat mandiri; satu baris per percakapan kind=group'
        $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.fw_chat_group.conversation_id IS
            'FK 1:1 ke fw_chat_conversation.id'
        $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.fw_chat_group.avatar IS
            'Path avatar opsional, mis. /storage/...'
        $sql$,
        v_schema
    );

    -- ── Sequence fw_chat_group_invite ──
    EXECUTE format(
        $sql$
        CREATE SEQUENCE IF NOT EXISTS %I.fw_chat_group_invite_id_seq
            INCREMENT 1
            MINVALUE 1
            MAXVALUE 9223372036854775807
            START 1
            CACHE 1
        $sql$,
        v_schema
    );

    -- ── Tabel undangan grup (pending / accepted / declined / cancelled) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.fw_chat_group_invite (
            id int8 NOT NULL DEFAULT nextval(%L::regclass),
            chat_group_id int8 NOT NULL,
            invited_user_id varchar(50) NOT NULL,
            invited_by varchar(50) NOT NULL,
            status %I.fw_chat_group_invite_status NOT NULL DEFAULT 'pending',
            created_at timestamptz NULL,
            responded_at timestamptz NULL
        )
        $sql$,
        v_schema, v_seq_invite, v_schema
    );

    EXECUTE format(
        $sql$
        ALTER SEQUENCE %I.fw_chat_group_invite_id_seq OWNED BY %I.fw_chat_group_invite.id
        $sql$,
        v_schema, v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'pk_fw_chat_group_invite'
          AND conrelid = to_regclass(format('%I.fw_chat_group_invite', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_group_invite
                ADD CONSTRAINT pk_fw_chat_group_invite PRIMARY KEY (id)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_fw_chat_group_invite_group'
          AND conrelid = to_regclass(format('%I.fw_chat_group_invite', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_group_invite
                ADD CONSTRAINT fk_fw_chat_group_invite_group
                FOREIGN KEY (chat_group_id)
                REFERENCES %I.fw_chat_group (id)
                ON DELETE CASCADE
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_fw_chat_group_invite_invited_user'
          AND conrelid = to_regclass(format('%I.fw_chat_group_invite', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_group_invite
                ADD CONSTRAINT fk_fw_chat_group_invite_invited_user
                FOREIGN KEY (invited_user_id)
                REFERENCES %I.fw_users (user_id)
                ON DELETE CASCADE
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_fw_chat_group_invite_invited_by'
          AND conrelid = to_regclass(format('%I.fw_chat_group_invite', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_group_invite
                ADD CONSTRAINT fk_fw_chat_group_invite_invited_by
                FOREIGN KEY (invited_by)
                REFERENCES %I.fw_users (user_id)
                ON DELETE CASCADE
                ON UPDATE CASCADE
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_fw_chat_group_invite_group
            ON %I.fw_chat_group_invite (chat_group_id)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_fw_chat_group_invite_invited_user_status
            ON %I.fw_chat_group_invite (invited_user_id, status)
        $sql$,
        v_schema
    );

    -- Satu undangan pending per (grup, user)
    EXECUTE format(
        $sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uk_fw_chat_group_invite_pending
            ON %I.fw_chat_group_invite (chat_group_id, invited_user_id)
            WHERE status = 'pending'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        COMMENT ON TABLE %I.fw_chat_group_invite IS
            'Undangan ke grup chat; user harus terima/tolak bila status pending'
        $sql$,
        v_schema
    );

    -- ── Soft leave pada peserta ──
    EXECUTE format(
        $sql$
        ALTER TABLE %I.fw_chat_participant
            ADD COLUMN IF NOT EXISTS left_at timestamptz NULL
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.fw_chat_participant.left_at IS
            'Waktu keluar grup (soft leave); assertParticipant wajib cek left_at IS NULL'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_fw_chat_participant_active
            ON %I.fw_chat_participant (conversation_id, user_id)
            WHERE left_at IS NULL
        $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL grup mandiri fw-chat diterapkan di schema %.', v_schema;
END $$;
