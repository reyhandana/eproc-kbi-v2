-- =============================================================================
-- 454 — verification_model → staged_onboarding (instansi GTN kode 1)
--
-- Diperlukan agar ajukan verifikasi memicu workflow VENDOR_ONBOARDING_VERIFICATION
-- dan antrian modul Onboarding Vendor (vendor-approval).
--
-- Schema: DB_PG_SCHEMA (eproc). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/454_tenant_verification_model_staged_onboarding.sql
-- =============================================================================

UPDATE eproc.tenant_config tc
SET
    tenant_config_json = jsonb_set(
        COALESCE(tc.tenant_config_json, '{}'::jsonb),
        '{verification_model}',
        '"staged_onboarding"'::jsonb,
        true
    ),
    updated_at = NOW()
WHERE tc.instansi_id = (
    SELECT instansi_id FROM eproc.instansi WHERE instansi_kode = '1' LIMIT 1
);
