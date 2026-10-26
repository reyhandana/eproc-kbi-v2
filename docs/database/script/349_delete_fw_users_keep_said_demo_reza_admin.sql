-- =============================================================================
-- 349 — Hapus semua fw_users kecuali keep-list
--
-- KEEP (username, case-insensitive):
--   said, demo, reza, admin_system
--
-- RISIKO: hapus permanen ±69 user + sesi + membership + tautan vendor_user /
-- persona demo yang merujuk user tersebut. Kolom audit domain (created_by dll.)
-- yang ON DELETE SET NULL akan dikosongkan otomatis oleh FK.
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
--   ./script/run-pg-sql.sh docs/database/script/349_delete_fw_users_keep_said_demo_reza_admin.sql
-- Setelah sukses: login ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_deleted int := 0;
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    -- Temp list user yang dihapus
    EXECUTE format('DROP TABLE IF EXISTS %I._tmp_users_to_delete', v_schema);
    EXECUTE format(
        $sql$
        CREATE TABLE %1$I._tmp_users_to_delete AS
        SELECT u.user_id, u.username
        FROM %1$I.fw_users u
        WHERE lower(u.username) NOT IN ('said', 'demo', 'reza', 'admin_system')
        $sql$,
        v_schema
    );

    EXECUTE format('SELECT count(*) FROM %I._tmp_users_to_delete', v_schema) INTO v_n;
    IF v_n = 0 THEN
        RAISE NOTICE '349: tidak ada user di luar keep-list.';
        EXECUTE format('DROP TABLE IF EXISTS %I._tmp_users_to_delete', v_schema);
        RETURN;
    END IF;

    -- ── Bersihkan RESTRICT dependents dulu ──
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.vendor_user vu
        WHERE vu.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.request_tim rt
        WHERE rt.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.pic p
        WHERE p.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    -- Inbox: attachment → message (sender RESTRICT)
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_inbox_message_attachment a
        WHERE a.created_by IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
           OR a.message_id IN (
                SELECT m.id FROM %1$I.fw_inbox_message m
                WHERE m.sender_user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
                   OR m.recipient_user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
           )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_inbox_message m
        WHERE m.sender_user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
           OR m.recipient_user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    -- Chat messages dari user yang dihapus
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_chat_message_read r
        WHERE r.message_id IN (
            SELECT m.id FROM %1$I.fw_chat_message m
            WHERE m.sender_user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        )
        $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_chat_message_star s
        WHERE s.message_id IN (
            SELECT m.id FROM %1$I.fw_chat_message m
            WHERE m.sender_user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        )
        $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_chat_attachment a
        WHERE a.message_id IN (
            SELECT m.id FROM %1$I.fw_chat_message m
            WHERE m.sender_user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        )
        $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_chat_message m
        WHERE m.sender_user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    -- Berita dibuat user yang dihapus
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_berita b
        WHERE b.created_by IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    -- Demo persona yang menarget / merujuk user yang dihapus
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_demo_persona p
        WHERE p.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    -- ── Auth / RBAC user-scoped ──
    EXECUTE format(
        $sql$
        UPDATE %1$I.fw_sessions s
        SET impersonate_user_id = NULL
        WHERE s.impersonate_user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_sessions s
        WHERE s.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_jwt_refresh_tokens t
        WHERE t.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_group_has_users g
        WHERE g.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_user_has_actions a
        WHERE a.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_user_has_modules m
        WHERE m.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_notifikasi n
        WHERE n.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_log_activity l
        WHERE l.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_user_id_legacy_map m
        WHERE m.new_user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
           OR m.old_user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );

    -- ── Hapus user ──
    EXECUTE format(
        $sql$
        DELETE FROM %1$I.fw_users u
        WHERE u.user_id IN (SELECT user_id FROM %1$I._tmp_users_to_delete)
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    EXECUTE format('DROP TABLE IF EXISTS %I._tmp_users_to_delete', v_schema);

    RAISE NOTICE '349: schema % — hapus % user; keep: said, demo, reza, admin_system.',
        v_schema, v_deleted;
END $$;
