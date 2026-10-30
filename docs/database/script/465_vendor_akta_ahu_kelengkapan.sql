-- =============================================================================
-- 465 — Jenis kelengkapan: Pengesahan/Penerimaan AHU (tab Akta)
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/465_vendor_akta_ahu_kelengkapan.sql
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
        SELECT i.instansi_id, grp.vendor_requirement_group_id,
               'AKTA_AHU', 'Pengesahan/Penerimaan AHU', 'form_file', false,
               'NONE', false, true, 1, false, true
        FROM %1$I.instansi i
        JOIN %1$I.vendor_requirement_group grp
          ON grp.instansi_id = i.instansi_id AND grp.kode = 'LEGAL'
        ON CONFLICT (instansi_id, kode) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.tender_requirement_vendor_map (
            instansi_id, tender_requirement_type_id, vendor_requirement_type_id, match_operator
        )
        SELECT tr.instansi_id, tr.tender_requirement_type_id, vr.vendor_requirement_type_id, 'conditional'
        FROM %1$I.tender_requirement_type tr
        JOIN %1$I.vendor_requirement_type vr
          ON vr.instansi_id = tr.instansi_id AND vr.kode = 'AKTA_AHU'
        WHERE tr.kode = 'REQ_AKTA'
        ON CONFLICT (tender_requirement_type_id, vendor_requirement_type_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '465: jenis AKTA_AHU (Pengesahan/Penerimaan AHU) terdaftar; wajib onboarding default tidak (atur di master-kelengkapan).';
END $$;
