-- =============================================================================
-- 466 — Laporan keuangan: Audited dan Non-Audited
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/466_vendor_keuangan_audited.sql
--
-- Profil penyedia (tab Keuangan) memilih jenis dari katalog.
-- Persyaratan umum REQ_LK tetap terpenuhi oleh audited ATAU non-audited
-- (atau jenis lama LAP_KEUANGAN).
-- Persyaratan REQ_LK_AUDIT hanya terpenuhi oleh Laporan Keuangan Audited.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %1$I.vendor_requirement_type (
            instansi_id, vendor_requirement_group_id, kode, nama, input_type, is_repeatable,
            validity_type, is_onboarding_required, is_counted, default_weight, is_critical, perlu_review
        )
        SELECT i.instansi_id, grp.vendor_requirement_group_id, t.kode, t.nama, 'form_file', true,
               'PERIOD', false, true, 1, false, true
        FROM %1$I.instansi i
        JOIN %1$I.vendor_requirement_group grp
          ON grp.instansi_id = i.instansi_id AND grp.kode = 'KEUANGAN'
        CROSS JOIN (VALUES
            ('LAP_KEUANGAN_AUDIT', 'Laporan Keuangan Audited'),
            ('LAP_KEUANGAN_NONAUDIT', 'Laporan Keuangan Non-Audited')
        ) AS t(kode, nama)
        ON CONFLICT (instansi_id, kode) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.tender_requirement_type (
            instansi_id, tender_requirement_group_id, kode, nama, source_mode, default_required, submission_envelope
        )
        SELECT i.instansi_id, grp.tender_requirement_group_id,
               'REQ_LK_AUDIT', 'Laporan Keuangan Audited', 'profile_or_upload', false, 'admin'
        FROM %1$I.instansi i
        JOIN %1$I.tender_requirement_group grp
          ON grp.instansi_id = i.instansi_id AND grp.kode = 'ADMIN'
        ON CONFLICT (instansi_id, kode) DO NOTHING
    $sql$, v_schema);

    -- REQ_LK (umum): salah satu jenis keuangan cukup.
    EXECUTE format($sql$
        INSERT INTO %1$I.tender_requirement_vendor_map (
            instansi_id, tender_requirement_type_id, vendor_requirement_type_id, match_operator
        )
        SELECT tr.instansi_id, tr.tender_requirement_type_id, vr.vendor_requirement_type_id, 'any'
        FROM %1$I.tender_requirement_type tr
        JOIN %1$I.vendor_requirement_type vr
          ON vr.instansi_id = tr.instansi_id
         AND vr.kode IN ('LAP_KEUANGAN_AUDIT', 'LAP_KEUANGAN_NONAUDIT')
        WHERE tr.kode = 'REQ_LK'
        ON CONFLICT (tender_requirement_type_id, vendor_requirement_type_id) DO NOTHING
    $sql$, v_schema);

    -- REQ_LK_AUDIT: hanya laporan audited.
    EXECUTE format($sql$
        INSERT INTO %1$I.tender_requirement_vendor_map (
            instansi_id, tender_requirement_type_id, vendor_requirement_type_id, match_operator
        )
        SELECT tr.instansi_id, tr.tender_requirement_type_id, vr.vendor_requirement_type_id, 'all'
        FROM %1$I.tender_requirement_type tr
        JOIN %1$I.vendor_requirement_type vr
          ON vr.instansi_id = tr.instansi_id AND vr.kode = 'LAP_KEUANGAN_AUDIT'
        WHERE tr.kode = 'REQ_LK_AUDIT'
        ON CONFLICT (tender_requirement_type_id, vendor_requirement_type_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '466: laporan keuangan audited / non-audited + persyaratan REQ_LK_AUDIT.';
END $$;
