-- =============================================================================
-- 481 — Status vendor: onboarding terpisah dari proses verifikasi
--
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten setelah lolos.
--   ./script/run-pg-sql.sh docs/database/script/481_vendor_status_onboarding.sql
--
-- vendor_status: onboarding | pending | active | deactivated | blacklisted
--   onboarding = sudah terdaftar, kelengkapan belum lengkap
--   pending    = Proses Verifikasi (diajukan, ditolak, atau revisi)
-- vendor_pengajuan_status: belum_diajukan | diajukan | ditolak | dikembalikan | disetujui
--
-- Migrasi: draft → onboarding, rejected → pending + ditolak.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        'ALTER TABLE %I.vendor ADD COLUMN IF NOT EXISTS vendor_pengajuan_status varchar(32)',
        v_schema
    );
    EXECUTE format('ALTER TABLE %I.vendor DROP CONSTRAINT IF EXISTS chk_vendor_status', v_schema);
    EXECUTE format('ALTER TABLE %I.vendor DROP CONSTRAINT IF EXISTS chk_vendor_pengajuan_status', v_schema);

    EXECUTE format($sql$
        UPDATE %I.vendor
           SET vendor_pengajuan_status = CASE
                   WHEN vendor_status = 'rejected' THEN 'ditolak'
                   WHEN vendor_status = 'pending' THEN COALESCE(NULLIF(vendor_pengajuan_status, ''), 'diajukan')
                   WHEN vendor_status = 'active' THEN COALESCE(NULLIF(vendor_pengajuan_status, ''), 'disetujui')
                   WHEN vendor_status IN ('deactivated', 'blacklisted') THEN COALESCE(vendor_pengajuan_status, 'disetujui')
                   ELSE COALESCE(NULLIF(vendor_pengajuan_status, ''), 'belum_diajukan')
               END,
               vendor_status = CASE
                   WHEN vendor_status = 'draft' THEN 'onboarding'
                   WHEN vendor_status = 'rejected' THEN 'pending'
                   ELSE vendor_status
               END
    $sql$, v_schema);

    EXECUTE format(
        $sql$ALTER TABLE %I.vendor ADD CONSTRAINT chk_vendor_status
             CHECK (vendor_status IN ('onboarding', 'pending', 'active', 'deactivated', 'blacklisted'))$sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ALTER TABLE %I.vendor ADD CONSTRAINT chk_vendor_pengajuan_status
             CHECK (
                 vendor_pengajuan_status IS NULL
                 OR vendor_pengajuan_status IN ('belum_diajukan', 'diajukan', 'ditolak', 'dikembalikan', 'disetujui')
             )$sql$,
        v_schema
    );
    EXECUTE format(
        $sql$COMMENT ON COLUMN %I.vendor.vendor_pengajuan_status IS
             'Posisi pengajuan: belum diajukan, diajukan, ditolak, dikembalikan, atau disetujui.'$sql$,
        v_schema
    );
END $$;
