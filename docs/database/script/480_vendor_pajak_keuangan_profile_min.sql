-- =============================================================================
-- 480 — Kelengkapan profil: minimal bulan pajak & keuangan dari katalog
--
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/480_vendor_pajak_keuangan_profile_min.sql
--
-- profile_min_count pada jenis PERIOD = jumlah bulan berbeda (bukan jumlah berkas).
-- Dua berkas pada bulan yang sama tetap mengisi satu slot.
-- Pajak dan keuangan tetap onboarding (bukan opsional seperti pembayaran).
--
-- LAP_PAJAK, LAP_KEUANGAN, LAP_KEUANGAN_AUDIT, LAP_KEUANGAN_NONAUDIT → min 3 bulan
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'vendor_requirement_type'
          AND column_name = 'profile_min_count'
    ) THEN
        RAISE EXCEPTION 'Kolom profile_min_count belum ada. Jalankan skrip 479 lebih dulu.';
    END IF;

    EXECUTE format($sql$
        COMMENT ON COLUMN %1$I.vendor_requirement_type.profile_min_count IS
            'Minimum data profil. Jenis form non-onboarding: jumlah baris (rekening, pengalaman). Jenis PERIOD: jumlah bulan berbeda (pajak, keuangan).'
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %1$I.vendor_requirement_type
           SET is_counted = true,
               is_onboarding_required = true,
               is_critical = false,
               profile_min_count = 3,
               updated_at = now()
         WHERE kode IN ('LAP_PAJAK', 'LAP_KEUANGAN', 'LAP_KEUANGAN_AUDIT', 'LAP_KEUANGAN_NONAUDIT')
    $sql$, v_schema);

    RAISE NOTICE '480: profile_min_count=3 untuk pajak dan keuangan (bulan berbeda).';
END $$;
