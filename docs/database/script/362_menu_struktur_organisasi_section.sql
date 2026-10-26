-- =============================================================================
-- 362 — Pindah menu struktur organisasi ke section Organisasi
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 091–093, 098–100 (modul struktur sudah terdaftar)
--
-- Modul yang dipindah dari Master Data:
--   master-level-instansi, master-level, master-instansi,
--   master-organisasi, master-user-instansi
--
-- Section baru (kode 017, setelah E-Katalog 016):
--   017;Organisasi;ti ti-sitemap/
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/362_menu_struktur_organisasi_section.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_menu text := '017;Organisasi;ti ti-sitemap/';
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET
            menu = %L,
            sort_order = CASE module_id
                WHEN 'master-level-instansi' THEN 126
                WHEN 'master-level' THEN 127
                WHEN 'master-instansi' THEN 128
                WHEN 'master-organisasi' THEN 129
                WHEN 'master-user-instansi' THEN 130
                ELSE sort_order
            END,
            onmenu = 1,
            updated_at = NOW()
        WHERE module_id IN (
            'master-level-instansi',
            'master-level',
            'master-instansi',
            'master-organisasi',
            'master-user-instansi'
        )
        $sql$,
        v_schema,
        v_menu
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    RAISE NOTICE '362: % modul → Organisasi (017) di schema %.', v_n, v_schema;
END $$;
