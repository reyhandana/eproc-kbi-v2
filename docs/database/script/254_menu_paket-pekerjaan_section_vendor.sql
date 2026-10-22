-- =============================================================================
-- 254 — Pindah menu: Paket Pekerjaan ke section sendiri "Vendor" (di bawah Inventory)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Urutan section sidebar (kode urut = awalan menu):
--   013 Contract Management
--   014 Inventory
--   015 Vendor            ← skrip ini (modul: paket-pekerjaan)
--
-- Sebelumnya: '011;Procurement;ti ti-building/' (sort_order 18, skrip 214).
-- Hak akses (RBAC) tidak berubah — hanya penempatan menu.
--
-- Idempoten: UPDATE by module_id.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/254_menu_paket-pekerjaan_section_vendor.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_n int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET
            menu = '015;Vendor;ti ti-briefcase/',
            sort_order = 1,
            updated_at = NOW()
        WHERE module_id = %L
        $sql$,
        v_schema, 'paket-pekerjaan'
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '254: paket-pekerjaan -> section Vendor (015) (% rows).', v_n;
END $$;
