-- =============================================================================
-- 363 — Section Organisasi langsung di bawah Master Data
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 362 (modul struktur di Organisasi) atau setara
--
-- Urutan sidebar (kode path):
--   … 016 E-Katalog → 018 Master Data → 019 Organisasi → 090 Message …
--
-- Perubahan:
--   1) menu 'Master Data' (tanpa kode / 015 lama) → '018;Master Data;ti ti-database/'
--   2) section Organisasi → '019;Organisasi;ti ti-sitemap/'
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/363_menu_organisasi_setelah_master_data.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_md text := '018;Master Data;ti ti-database/';
    v_org text := '019;Organisasi;ti ti-sitemap/';
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Master Data: kode 018 (setelah E-Katalog 016)
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L, updated_at = NOW()
        WHERE menu = 'Master Data'
           OR menu = 'Master Data/'
           OR menu LIKE '015;Master Data%%'
           OR menu LIKE '018;Master Data%%'
        $sql$,
        v_schema,
        v_md
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '363: % modul → Master Data (018).', v_n;

    -- Organisasi: kode 019 (langsung setelah Master Data)
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L, updated_at = NOW()
        WHERE module_id IN (
            'master-level-instansi',
            'master-level',
            'master-instansi',
            'master-organisasi',
            'master-user-instansi'
        )
           OR menu LIKE '017;Organisasi%%'
           OR menu LIKE '019;Organisasi%%'
        $sql$,
        v_schema,
        v_org
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '363: % modul → Organisasi (019, setelah Master Data).', v_n;

    RAISE NOTICE '363: Organisasi di bawah Master Data (schema %).', v_schema;
END $$;
