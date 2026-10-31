-- =============================================================================
-- 479 — Kelengkapan profil: minimal data pembayaran & pengalaman (bukan onboarding)
--
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/479_vendor_pembayaran_pengalaman_profile_min.sql
--
-- Kolom profile_min_count pada vendor_requirement_type:
--   dihitung di persen kelengkapan data profil bila is_counted=true dan
--   is_onboarding_required=false. Tidak masuk ambang kepatuhan / ajuan verifikasi.
--
-- PEMBAYARAN → minimal 1 baris vendor_bank
-- PENGALAMAN → minimal 1 baris vendor_pengalaman
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format($sql$
        ALTER TABLE %1$I.vendor_requirement_type
            ADD COLUMN IF NOT EXISTS profile_min_count integer NOT NULL DEFAULT 0
    $sql$, v_schema);

    EXECUTE format($sql$
        ALTER TABLE %1$I.vendor_requirement_type
            DROP CONSTRAINT IF EXISTS chk_vendor_requirement_profile_min_count
    $sql$, v_schema);
    EXECUTE format($sql$
        ALTER TABLE %1$I.vendor_requirement_type
            ADD CONSTRAINT chk_vendor_requirement_profile_min_count
            CHECK (profile_min_count >= 0 AND profile_min_count <= 99)
    $sql$, v_schema);

    EXECUTE format($sql$
        COMMENT ON COLUMN %1$I.vendor_requirement_type.profile_min_count IS
            'Minimum baris/data profil (mis. rekening, pengalaman) untuk persen kelengkapan data. Hanya berlaku bila is_counted=true dan is_onboarding_required=false.'
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %1$I.vendor_requirement_type
           SET is_counted = true,
               is_onboarding_required = false,
               is_critical = false,
               perlu_review = false,
               berlaku_tipe = 'semua',
               profile_min_count = 1,
               updated_at = now()
         WHERE kode = 'PEMBAYARAN'
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %1$I.vendor_requirement_type
           SET is_counted = true,
               is_onboarding_required = false,
               is_critical = false,
               perlu_review = false,
               berlaku_tipe = 'semua',
               profile_min_count = 1,
               updated_at = now()
         WHERE kode = 'PENGALAMAN'
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %1$I.vendor_requirement_type
           SET profile_min_count = 0,
               updated_at = now()
         WHERE kode NOT IN (
                'PEMBAYARAN', 'PENGALAMAN',
                'LAP_PAJAK', 'LAP_KEUANGAN', 'LAP_KEUANGAN_AUDIT', 'LAP_KEUANGAN_NONAUDIT'
           )
           AND profile_min_count <> 0
    $sql$, v_schema);

    RAISE NOTICE '479: profile_min_count — PEMBAYARAN/PENGALAMAN min 1 (profil saja, bukan onboarding).';
END $$;
