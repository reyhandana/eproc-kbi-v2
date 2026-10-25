-- =============================================================================
-- 328 — Menu Planning: RKAP di atas RUP
--
-- Target PostgreSQL:
--   host     : 127.0.0.1
--   database : integra_app
--   schema   : DB_PG_SCHEMA=eproc (apps/api/.env)
--
-- Saat ini di section 008 Planning:
--   plan      RUP                      sort_order 12
--   plan-rkap Rencana Anggaran (RKAP)  sort_order 13
--
-- Perubahan: plan-rkap.sort_order = 11. RUP tidak diubah.
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit terpisah.
-- Eksekusi setelah konfirmasi:
--   bash script/run-pg-sql.sh docs/database/script/328_menu_plan-rkap_di_atas_rup.sql
-- Setelah sukses: login ulang agar urutan sidebar terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc' -- v_schema_default; samakan dengan DB_PG_SCHEMA
    );
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel fw_modules pada schema % belum tersedia.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET sort_order = 11,
            updated_at = NOW()
        WHERE module_id = 'plan-rkap'
          AND menu LIKE '008;Planning%%'
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    IF v_n = 0 THEN
        RAISE NOTICE '328: plan-rkap tidak ada di menu Planning; tidak ada baris yang diubah.';
    ELSE
        RAISE NOTICE '328: plan-rkap sort_order = 11, di atas RUP pada schema %.', v_schema;
    END IF;
END $$;
