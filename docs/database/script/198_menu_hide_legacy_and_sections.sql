-- =============================================================================
-- 198 — Sembunyikan modul legacy; section Contract / Inventory; Dashboard di atas
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Hapus dari sidebar (active=0, onmenu=0):
--   prakondisi, tender, evaluasi, penetapan
--
-- Pindah & urut:
--   dashboard-procurement → section Procurement, sort_order paling atas (1)
--   kontrak               → 013;Contract Management (di bawah Vendor Management)
--   inventory             → 014;Inventory (di bawah Contract Management)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/198_menu_hide_legacy_and_sections.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- ── Sembunyikan modul legacy (digantikan tahap terpisah / alur baru) ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET active = 0,
            onmenu = 0,
            updated_at = NOW()
        WHERE module_id IN ('prakondisi', 'tender', 'evaluasi', 'penetapan')
        $sql$,
        v_schema
    );

    -- ── Dashboard Pengadaan: paling atas di section Procurement ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '010;Procurement;ti ti-building/',
            sort_order = 1,
            onmenu = 1,
            active = 1,
            updated_at = NOW()
        WHERE module_id = 'dashboard-procurement'
        $sql$,
        v_schema
    );

    -- ── Contract Management (di bawah Vendor Management = 012) ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '013;Contract Management;ti ti-file-text/',
            onmenu = 1,
            active = 1,
            updated_at = NOW()
        WHERE module_id = 'kontrak'
        $sql$,
        v_schema
    );

    -- ── Inventory (di bawah Contract Management) ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = '014;Inventory;ti ti-package/',
            onmenu = 1,
            active = 1,
            updated_at = NOW()
        WHERE module_id = 'inventory'
        $sql$,
        v_schema
    );

    RAISE NOTICE '198: legacy disembunyikan; Contract/Inventory + Dashboard diperbarui (schema %).', v_schema;
END $$;
