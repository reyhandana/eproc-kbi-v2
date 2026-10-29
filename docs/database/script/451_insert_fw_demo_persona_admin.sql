-- =============================================================================
-- 451 — Persona demo: akun admin (+ admin_system bila ada)
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Menambahkan ke fw_demo_persona:
--   - username admin (super admin, sort 5)
--   - username admin_system (grup admin-sistem, sort 7)
--
-- Prasyarat: 342 (fw_demo_persona). Idempoten: ON CONFLICT (user_id).
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/451_insert_fw_demo_persona_admin.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_actor text := 'system';
    v_n integer := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_demo_persona', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel fw_demo_persona belum ada. Jalankan 342 dulu.';
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %1$I.fw_demo_persona (user_id, label, sort_order, active, created_by, updated_by)
        SELECT
            u.user_id,
            left(
                COALESCE(
                    NULLIF(trim(u.nama), ''),
                    CASE lower(u.username)
                        WHEN 'admin' THEN 'Administrator'
                        WHEN 'admin_system' THEN 'Administrator Sistem'
                        ELSE u.username
                    END
                ),
                120
            ),
            CASE lower(u.username)
                WHEN 'admin' THEN 5
                WHEN 'admin_system' THEN 7
                ELSE 15
            END,
            1,
            %2$L,
            %2$L
        FROM %1$I.fw_users u
        WHERE u.active = 1
          AND lower(u.username) IN ('admin', 'admin_system')
        ON CONFLICT (user_id) DO UPDATE
        SET
            label = EXCLUDED.label,
            sort_order = EXCLUDED.sort_order,
            active = 1,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        $sql$,
        v_schema,
        v_actor
    );

    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '451: persona admin/admin_system — baris diproses (insert/update): % (schema %).', v_n, v_schema;
END $$;
