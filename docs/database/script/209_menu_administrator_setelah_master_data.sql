-- =============================================================================
-- 209 — Section Administrator di bawah Master Data
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Urutan folder (kode path):
--   … 014 Inventory → 015 Master Data → 016 Administrator → 090 Message …
--
-- Perubahan:
--   1) menu 'Master Data' (tanpa kode) → '015;Master Data;ti ti-database/'
--   2) '001;Administrator;…' → '016;Administrator;pi pi-cog/'
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/209_menu_administrator_setelah_master_data.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_md text := '015;Master Data;ti ti-database/';
    v_adm text := '016;Administrator;pi pi-cog/';
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Master Data: beri kode 015 (setelah Inventory 014)
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L, updated_at = NOW()
        WHERE menu = 'Master Data'
           OR menu = 'Master Data/'
           OR menu LIKE '015;Master Data%%'
        $sql$,
        v_schema,
        v_md
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '209: % modul → Master Data (015).', v_n;

    -- Administrator: pindah dari 001 ke 016 (setelah Master Data)
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L, updated_at = NOW()
        WHERE menu LIKE '001;Administrator%%'
           OR menu LIKE '016;Administrator%%'
        $sql$,
        v_schema,
        v_adm
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '209: % modul → Administrator (016).', v_n;

    RAISE NOTICE '209: Administrator setelah Master Data (schema %).', v_schema;
END $$;
