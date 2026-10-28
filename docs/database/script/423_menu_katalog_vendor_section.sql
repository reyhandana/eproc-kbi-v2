-- =============================================================================
-- 423 — Section Katalog Vendor (pisah dari Portal Vendor)
--
-- Target PostgreSQL:
--   host / database / schema : DB_* / DB_PG_SCHEMA di apps/api/.env
--   schema proyek ini        : eproc
--
-- Urutan sidebar (kode path, setelah 365):
--   016 Portal Vendor
--   017 Katalog Vendor   ← baru (slot kosong; 018 Master Data / 019 Organisasi tetap)
--
-- Modul yang dipindah (menu saja; RBAC module_id tidak berubah):
--   onmenu=1 : vendor-katalog, vendor-katalog-penawaran, vendor-katalog-kontrak
--   onmenu=0 : vendor-katalog-edit, vendor-katalog-view
--
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/423_menu_katalog_vendor_section.sql
-- Setelah sukses: login ulang agar boot menu termuat.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_menu text := '017;Katalog Vendor;ti ti-tags/';
    v_n int := 0;
    v_gid text;
    r record;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET menu = %L, updated_at = NOW()
        WHERE module_id IN (
            'vendor-katalog',
            'vendor-katalog-penawaran',
            'vendor-katalog-kontrak',
            'vendor-katalog-edit',
            'vendor-katalog-view'
        )
        $sql$,
        v_schema,
        v_menu
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    -- Grant tetap (idempotent): pindah section tidak boleh menghapus izin grup vendor.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        FOR r IN
            SELECT unnest(ARRAY[
                'vendor-katalog',
                'vendor-katalog-penawaran',
                'vendor-katalog-kontrak',
                'vendor-katalog-edit',
                'vendor-katalog-view'
            ]) AS module_id
        LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
                SELECT %2$L, %3$L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$, v_schema, v_gid, r.module_id);

            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
                FROM %1$I.fw_actions a
                WHERE a.module_id = %3$L
                  AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, r.module_id);
        END LOOP;
    END LOOP;

    RAISE NOTICE
        '423: Katalog Vendor=017 (% modul) di schema %. Login ulang agar menu boot.',
        v_n, v_schema;
END $$;
