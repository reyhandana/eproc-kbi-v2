-- =============================================================================
-- 313 — Section Administrator di bawah Developer
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Urutan sidebar (kode path):
--   … 090 Message → 878 Developer → 879 Administrator
--
-- Perubahan:
--   '001;Administrator;…' / '016;Administrator;…' → '879;Administrator;pi pi-cog/'
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   bash script/run-pg-sql.sh docs/database/script/313_menu_administrator_setelah_developer.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_adm text := '879;Administrator;pi pi-cog/';
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L, updated_at = NOW()
        WHERE menu LIKE '001;Administrator%%'
           OR menu LIKE '016;Administrator%%'
           OR menu LIKE '879;Administrator%%'
        $sql$,
        v_schema,
        v_adm
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '313: % modul → Administrator (879, setelah Developer 878).', v_n;
END $$;
