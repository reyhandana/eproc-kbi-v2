-- =============================================================================
-- 278 — Grup RBAC Contract Management (desain §6)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- Produces: fw_groups
--   • contract-owner   — PIC / pemilik kontrak, mengawasi pelaksanaan
--   • pengawas-teknis  — verifikasi progres dan inspeksi
--   • penilai-vendor   — evaluasi kinerja vendor (Fase 3)
--
-- Tidak meng-assign fw_group_has_modules / fw_group_has_actions.
-- Grup yang sudah ada (developer, tim-pengadaan, vendor, pemeriksa-bast,
-- keuangan/keu, executive) tidak diubah.
--
-- Idempoten: ON CONFLICT (group_id) DO NOTHING
-- Eksekusi hanya setelah konfirmasi (rule 23) — jangan dijalankan otomatis:
--   ./script/run-pg-sql.sh docs/database/script/278_insert_contract_cm_groups.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_groups', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_groups tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_groups (group_id, name, description, level, active, created_at, updated_at)
        VALUES
            (
                'contract-owner',
                'Pemilik Kontrak',
                'PIC / pemilik kontrak — mengawasi pelaksanaan kontrak',
                0, 1, NOW(), NOW()
            ),
            (
                'pengawas-teknis',
                'Pengawas Teknis',
                'Pengawas teknis — verifikasi progres pekerjaan dan inspeksi serah terima',
                0, 1, NOW(), NOW()
            ),
            (
                'penilai-vendor',
                'Penilai Vendor',
                'Penilai kinerja vendor — evaluasi setelah pelaksanaan kontrak',
                0, 1, NOW(), NOW()
            )
        ON CONFLICT (group_id) DO NOTHING
        $sql$,
        v_schema
    );

    RAISE NOTICE '278: grup contract-owner, pengawas-teknis, penilai-vendor dicatat di schema % (yang sudah ada dilewati).', v_schema;
END $$;
