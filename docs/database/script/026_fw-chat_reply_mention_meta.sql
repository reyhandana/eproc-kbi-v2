-- =============================================================================
-- 026 — fw-chat: dokumentasi meta reply/mention (tanpa DDL baru)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default dev: fw26v2)
--
-- Kolom fw_chat_message.reply_to_message_id sudah ada di baseline DDL.
-- Kolom fw_chat_message.meta (json) dipakai aplikasi untuk mention:
--   { "mentions": [ { "type": "user", "user_id": "…", "username": "…" }, { "type": "all" } ] }
--
-- Perubahan aplikasi:
--   • data.insert — reply_to_message_id, mention_user_ids[], mention_all
--   • data.participants — DM + grup (untuk picker @mention)
--
-- Idempoten: UPDATE deskripsi action saja
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_actions
        SET
            description = 'Daftar peserta aktif percakapan (DM + grup) — picker @mention',
            updated_at = NOW()
        WHERE module_id = 'fw-chat'
          AND action_id = 'data_participants'
        $sql$,
        v_schema
    );

    RAISE NOTICE 'Meta reply/mention fw-chat — tidak ada DDL baru. Schema %.', v_schema;
END $$;
