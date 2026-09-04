-- =============================================================================
-- 029 — Seed fw_groups aktor bisnis E-Procurement (Plan 02 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Baseline restore boilerplate : itgfw_nodejs
--   • Dev lokal proyek ini         : fw26v2 (samakan v_schema_default)
--
-- Produces: 12 group_id eProcurement (Tech Spec §7) — tanpa developer
-- Idempoten: ON CONFLICT (group_id) DO NOTHING
-- Tidak menyentuh group FW existing (developer, admin, eo-*, dll.)
-- Assignment fw_group_has_modules / fw_group_has_actions: plan modul berikutnya
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'fw26v2'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_groups', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_groups tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    -- ── fw_groups — aktor bisnis eProcurement ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_groups (group_id, name, description, level, active, created_at, updated_at)
        VALUES
            (
                'admin-sistem',
                'Admin Sistem',
                'Admin Sistem — konfigurasi engine eProcurement dan manajemen user/RBAC bawaan FW',
                0, 1, NOW(), NOW()
            ),
            (
                'admin-master-data',
                'Admin Master Data',
                'Admin Master Data — kelola referensi dan master data eProcurement',
                0, 1, NOW(), NOW()
            ),
            (
                'unit-pemohon',
                'Unit Pemohon',
                'Unit Pemohon/Pengusul — rencana, prakondisi, dan usulan pengadaan',
                0, 1, NOW(), NOW()
            ),
            (
                'approver',
                'Approver',
                'Approver prakondisi, rencana, dan usulan pengadaan',
                0, 1, NOW(), NOW()
            ),
            (
                'tim-pengadaan',
                'Tim Pengadaan',
                'Tim Pengadaan / UMU-PTI — paket, tender, bidding, evaluasi, penetapan, kontrak',
                0, 1, NOW(), NOW()
            ),
            (
                'keu',
                'Keuangan (pluggable)',
                'Anggota Tim Kontrol Keuangan (pluggable, opsional) — usulan dan evaluasi',
                0, 1, NOW(), NOW()
            ),
            (
                'kepatuhan',
                'Kepatuhan (pluggable)',
                'Anggota Tim Kontrol Kepatuhan (pluggable, opsional) — usulan dan evaluasi',
                0, 1, NOW(), NOW()
            ),
            (
                'tim-pemeriksa',
                'Tim Pemeriksa',
                'Tim Pemeriksa (pluggable, opsional) — approval BA evaluasi',
                0, 1, NOW(), NOW()
            ),
            (
                'legal',
                'Legal',
                'Legal — handoff kontrak (pola A)',
                0, 1, NOW(), NOW()
            ),
            (
                'pemeriksa-bast',
                'Pemeriksa BAST',
                'Pemeriksa BAST — approval BAST kontrak (pola B)',
                0, 1, NOW(), NOW()
            ),
            (
                'vendor',
                'Vendor/Penyedia',
                'Vendor/Penyedia — profil sendiri, tender, bidding (akses own-data)',
                0, 1, NOW(), NOW()
            ),
            (
                'executive',
                'Executive',
                'Executive/Manajemen — dashboard dan laporan (read-only)',
                0, 1, NOW(), NOW()
            )
        ON CONFLICT (group_id) DO NOTHING
        $sql$,
        v_schema
    );
END $$;
