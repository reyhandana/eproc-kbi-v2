-- =============================================================================
-- 370 — Urutan menu Procurement Stage = urutan tahap katalog (md_tahap)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- Acuan urutan: docs/database/script/268_remap_md_tahap_katalog.sql §7
--   (md_tahap.tahap_urutan). Modul list stage di sidebar memakai sort_order
--   yang sama agar tidak jatuh ke alfabet setelah Pengumuman.
--
-- Urutan yang diterapkan (module_id → sort_order):
--   stage-pengumuman       10
--   stage-kualifikasi      20
--   stage-aanwijzing       30
--   stage-beauty-contest   40
--   stage-bidding          50
--   stage-evaluasi         60
--   stage-negosiasi        70
--   stage-reverse-auction  80
--   stage-masa-sanggah    100
--
-- Tidak diubah: menu path, onmenu, icon, modul -edit/-process/-ba, penetapan.
--
-- Agent tidak menjalankan skrip ini tanpa konfirmasi eksplisit user (rule 23).
-- Eksekusi manual setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/370_menu_procurement_stage_sort_by_tahap.sql
-- Setelah sukses: login ulang / refresh boot agar menu terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules m
        SET sort_order = v.urut,
            updated_at = NOW()
        FROM (VALUES
            ('stage-pengumuman', 10),
            ('stage-kualifikasi', 20),
            ('stage-aanwijzing', 30),
            ('stage-beauty-contest', 40),
            ('stage-bidding', 50),
            ('stage-evaluasi', 60),
            ('stage-negosiasi', 70),
            ('stage-reverse-auction', 80),
            ('stage-masa-sanggah', 100)
        ) AS v(module_id, urut)
        WHERE m.module_id = v.module_id
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;

    RAISE NOTICE '370: diperbarui % baris sort_order Procurement Stage (schema %).', v_n, v_schema;
END $$;
