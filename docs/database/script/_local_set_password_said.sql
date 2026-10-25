-- =============================================================================
-- Lokal saja — set password akun `said` dan pastikan grup `developer`
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Bukan skrip bersama. Jangan di-commit (berisi hash password lokal).
--
-- Eksekusi manual:
--   ./script/run-pg-sql.sh docs/database/script/_local_set_password_said.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_user_id text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    SELECT user_id INTO v_user_id FROM fw_users WHERE username = 'said';
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Akun said tidak ditemukan di schema %.', v_schema;
    END IF;

    UPDATE fw_users
       SET password = '$2b$10$VG/Ddx44JNuvlZci99E6MO9JvyTm5bc/C7cXVROITSHFnTUUaaQTW',
           active = 1,
           updated_at = NOW()
     WHERE user_id = v_user_id;

    INSERT INTO fw_group_has_users (group_id, user_id, created_at, updated_at)
    SELECT 'developer', v_user_id, NOW(), NOW()
     WHERE EXISTS (SELECT 1 FROM fw_groups WHERE group_id = 'developer')
       AND NOT EXISTS (
           SELECT 1 FROM fw_group_has_users g
            WHERE g.group_id = 'developer' AND g.user_id = v_user_id
       );

    RAISE NOTICE 'Password said diperbarui; grup developer dipastikan (schema %).', v_schema;
END $$;
