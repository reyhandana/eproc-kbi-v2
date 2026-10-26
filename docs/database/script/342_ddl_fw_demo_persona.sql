-- =============================================================================
-- 342 — DDL mode demo: tabel persona + kolom impersonate di sesi
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: CREATE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/342_ddl_fw_demo_persona.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.fw_demo_persona (
            persona_id      bigserial PRIMARY KEY,
            user_id         varchar(50) NOT NULL,
            label           varchar(120) NULL,
            sort_order      integer NOT NULL DEFAULT 0,
            active          smallint NOT NULL DEFAULT 1,
            created_by      varchar(50) NULL,
            updated_by      varchar(50) NULL,
            created_at      timestamptz NOT NULL DEFAULT NOW(),
            updated_at      timestamptz NOT NULL DEFAULT NOW(),
            CONSTRAINT fw_demo_persona_user_uid UNIQUE (user_id),
            CONSTRAINT fw_demo_persona_active_chk CHECK (active IN (0, 1))
        )
    $sql$, v_schema);

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS fw_demo_persona_sort_idx ON %I.fw_demo_persona (active, sort_order, persona_id)',
        v_schema
    );

    -- Impersonasi aktif disimpan di sesi login akun demo (JWT sub tetap demo).
    EXECUTE format(
        'ALTER TABLE %I.fw_sessions ADD COLUMN IF NOT EXISTS impersonate_user_id varchar(50) NULL',
        v_schema
    );

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS fw_sessions_impersonate_user_idx ON %I.fw_sessions (impersonate_user_id) WHERE impersonate_user_id IS NOT NULL',
        v_schema
    );

    RAISE NOTICE '342: fw_demo_persona + fw_sessions.impersonate_user_id siap di schema %.', v_schema;
END $$;
