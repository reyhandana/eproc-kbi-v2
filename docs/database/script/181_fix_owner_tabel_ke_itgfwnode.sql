-- =============================================================================
-- 181 — Perbaikan kepemilikan tabel: pindahkan tabel milik `postgres` ke `itgfwnode`
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Latar belakang: skrip DDL sebelumnya dijalankan dengan akun `postgres`, sehingga tabel barunya
--   dimiliki `postgres` tanpa hak untuk `itgfwnode` (akun yang dipakai aplikasi). Akibatnya aplikasi
--   menampilkan "permission denied for table …" (mis. paket_proc_req) dan halaman tahap kosong.
-- Perubahan: ALTER TABLE/SEQUENCE/VIEW ... OWNER TO itgfwnode untuk semua objek schema yang dimiliki `postgres`.
--   Tidak mengubah data. Idempoten (objek yang sudah milik itgfwnode tidak disentuh).
-- Eksekusi manual / setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/181_fix_owner_tabel_ke_itgfwnode.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_app text := 'itgfwnode';
    r record;
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_app) THEN
        RAISE EXCEPTION 'Role % tidak ditemukan.', v_app;
    END IF;
    FOR r IN
        SELECT c.relname, c.relkind FROM pg_class c
         WHERE c.relnamespace = v_schema::regnamespace AND pg_get_userbyid(c.relowner) = 'postgres' AND c.relkind IN ('r', 'p', 'S', 'v', 'm')
         ORDER BY c.relkind, c.relname
    LOOP
        EXECUTE format('ALTER %s %I.%I OWNER TO %I',
            CASE r.relkind WHEN 'S' THEN 'SEQUENCE' WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' ELSE 'TABLE' END, v_schema, r.relname, v_app);
        v_n := v_n + 1;
    END LOOP;
    RAISE NOTICE '181: % objek dipindahkan ke % (schema %).', v_n, v_app, v_schema;
END $$;
