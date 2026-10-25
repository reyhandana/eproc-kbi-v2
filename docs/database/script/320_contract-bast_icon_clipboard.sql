-- =============================================================================
-- 320 — Perbaiki ikon menu contract-bast (subset Tabler)
-- Schema: nilai DB_PG_SCHEMA di apps/api/.env (diset lewat run-pg-sql.sh → app.schema).
--
-- Masalah: icon `ti ti-clipboard-check` tidak ada di subset webfont Tabler FW,
-- sehingga ikon menu kosong. Diganti ke `ti ti-clipboard` yang sudah di-subset.
--
-- Cara jalankan (setelah konfirmasi):
--   ./script/run-pg-sql.sh docs/database/script/320_contract-bast_icon_clipboard.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := nullif(current_setting('app.schema', true), '');
BEGIN
    IF v_schema IS NULL THEN
        RAISE EXCEPTION 'app.schema belum diset. Jalankan lewat script/run-pg-sql.sh.';
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET
            icon = 'ti ti-clipboard',
            menu = CASE
                WHEN menu LIKE '%%clipboard-check%%'
                    THEN replace(menu, 'ti ti-clipboard-check', 'ti ti-clipboard')
                ELSE menu
            END,
            updated_at = NOW()
        WHERE module_id = 'contract-bast'
        $sql$,
        v_schema
    );

    RAISE NOTICE '320: ikon contract-bast → ti ti-clipboard di schema %.', v_schema;
END $$;
