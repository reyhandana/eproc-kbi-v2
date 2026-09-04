-- =============================================================================
-- 024 — fw-chat: hapus saluran grup fw_groups lama + DROP kolom fw_group_id
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Prasyarat: 023_fw-chat_group_ddl.sql sudah dijalankan
-- PERINGATAN: menghapus percakapan grup lama (irreversible) — backup DB dulu
--
-- Idempoten: DELETE aman diulang; DROP IF EXISTS
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_deleted int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_chat_conversation', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_chat_conversation tidak ditemukan.', v_schema;
    END IF;

    -- ── Clean break: hapus percakapan grup terikat fw_groups ──
    -- Pesan, peserta, lampiran, fw_chat_group (bila ada) ikut CASCADE dari conversation
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_chat_conversation
        WHERE kind = 'group'
          AND fw_group_id IS NOT NULL
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RAISE NOTICE 'Menghapus % percakapan grup lama (fw_group_id).', v_deleted;

    -- ── Lepas FK & index fw_group_id ──
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_fw_chat_conversation_group'
          AND conrelid = to_regclass(format('%I.fw_chat_conversation', v_schema))
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_conversation
                DROP CONSTRAINT fk_fw_chat_conversation_group
            $sql$,
            v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        DROP INDEX IF EXISTS %I.idx_16675_fw_chat_conversation_fw_group_id
        $sql$,
        v_schema
    );

    -- ── Hapus kolom fw_group_id ──
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'fw_chat_conversation'
          AND column_name = 'fw_group_id'
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.fw_chat_conversation
                DROP COLUMN fw_group_id
            $sql$,
            v_schema
        );
    END IF;

    EXECUTE format(
        $sql$
        COMMENT ON COLUMN %I.fw_chat_conversation.title IS
            'Nama tampilan; untuk kind=group disinkronkan dari fw_chat_group.name'
        $sql$,
        v_schema
    );

    RAISE NOTICE 'Kolom fw_group_id dihapus dari %.fw_chat_conversation.', v_schema;
END $$;
