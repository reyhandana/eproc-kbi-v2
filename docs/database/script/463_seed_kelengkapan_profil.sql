-- =============================================================================
-- 463 — Jenis kelengkapan profil (identitas, PIC, alamat, pembayaran, pengalaman, manajerial)
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/463_seed_kelengkapan_profil.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %1$I.vendor_requirement_group (instansi_id, kode, nama, sort_order)
        SELECT i.instansi_id, g.kode, g.nama, g.sort_order
        FROM %1$I.instansi i
        CROSS JOIN (VALUES
            ('PROFIL', 'Profil', 0),
            ('PEMBAYARAN', 'Pembayaran', 4),
            ('PENGALAMAN', 'Pengalaman', 5)
        ) AS g(kode, nama, sort_order)
        ON CONFLICT (instansi_id, kode) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.vendor_requirement_type (
            instansi_id, vendor_requirement_group_id, kode, nama, input_type, is_repeatable,
            validity_type, is_onboarding_required, is_counted, default_weight, is_critical, perlu_review
        )
        SELECT i.instansi_id, grp.vendor_requirement_group_id, t.kode, t.nama, t.input_type, false,
               'NONE', t.onboarding, true, 1, t.critical, false
        FROM %1$I.instansi i
        JOIN %1$I.vendor_requirement_group grp ON grp.instansi_id = i.instansi_id
        JOIN (VALUES
            ('PROFIL', 'IDENTITAS', 'Identitas', 'form', true, true),
            ('PROFIL', 'PIC', 'PIC', 'form', true, false),
            ('PROFIL', 'ALAMAT', 'Alamat', 'form', true, false),
            ('LEGAL', 'MANAJERIAL', 'Manajerial', 'form', false, false),
            ('PEMBAYARAN', 'PEMBAYARAN', 'Pembayaran', 'form', false, false),
            ('PENGALAMAN', 'PENGALAMAN', 'Pengalaman', 'form', false, false)
        ) AS t(group_kode, kode, nama, input_type, onboarding, critical)
          ON t.group_kode = grp.kode
        ON CONFLICT (instansi_id, kode) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '463: jenis kelengkapan profil (identitas dihitung 1).';
END $$;
