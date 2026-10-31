-- =============================================================================
-- 474 — Kelengkapan vendor: berlaku per tipe, kunci bulan, KTP, KBLI
--
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/474_vendor_kelengkapan_berlaku_tipe_period.sql
--
-- Tidak mengubah ambang aktivasi. Pajak dan keuangan badan masuk penyebut
-- sebagai kolam 3 bulan, bukan item kritis.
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
            ADD COLUMN IF NOT EXISTS berlaku_tipe varchar(16) NOT NULL DEFAULT 'semua'
    $sql$, v_schema);

    EXECUTE format($sql$
        ALTER TABLE %1$I.vendor_requirement_type
            DROP CONSTRAINT IF EXISTS chk_vendor_requirement_berlaku_tipe
    $sql$, v_schema);
    EXECUTE format($sql$
        ALTER TABLE %1$I.vendor_requirement_type
            ADD CONSTRAINT chk_vendor_requirement_berlaku_tipe
            CHECK (berlaku_tipe IN ('perorangan', 'badan', 'semua'))
    $sql$, v_schema);

    EXECUTE format($sql$
        ALTER TABLE %1$I.vendor_dokumen
            ADD COLUMN IF NOT EXISTS period_key char(7) NULL
    $sql$, v_schema);
    EXECUTE format($sql$
        ALTER TABLE %1$I.vendor_dokumen
            DROP CONSTRAINT IF EXISTS chk_vendor_dokumen_period_key
    $sql$, v_schema);
    EXECUTE format($sql$
        ALTER TABLE %1$I.vendor_dokumen
            ADD CONSTRAINT chk_vendor_dokumen_period_key
            CHECK (period_key IS NULL OR period_key ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
    $sql$, v_schema);

    EXECUTE format($sql$
        ALTER TABLE %1$I.vendor_dokumen DROP CONSTRAINT IF EXISTS chk_vendor_dokumen_kategori
    $sql$, v_schema);
    EXECUTE format($sql$
        ALTER TABLE %1$I.vendor_dokumen
            ADD CONSTRAINT chk_vendor_dokumen_kategori
            CHECK (vendor_dokumen_kategori IN ('nib', 'izin', 'akta', 'pajak', 'keuangan', 'ktp'))
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %1$I.vendor_requirement_type
           SET berlaku_tipe = 'badan',
               updated_at = now()
         WHERE kode IN (
            'NIB', 'KBLI', 'AKTA_PENDIRIAN', 'AKTA_PERUBAHAN', 'AKTA_AHU', 'MANAJERIAL',
            'LAP_PAJAK', 'LAP_KEUANGAN', 'LAP_KEUANGAN_AUDIT', 'LAP_KEUANGAN_NONAUDIT'
         )
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %1$I.vendor_requirement_type
           SET berlaku_tipe = 'semua',
               updated_at = now()
         WHERE kode IN ('IDENTITAS', 'PIC', 'ALAMAT', 'IZIN', 'PEMBAYARAN', 'PENGALAMAN', 'NPWP')
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %1$I.vendor_requirement_type
           SET is_onboarding_required = true,
               is_critical = false,
               updated_at = now()
         WHERE kode IN ('LAP_PAJAK', 'LAP_KEUANGAN', 'LAP_KEUANGAN_AUDIT', 'LAP_KEUANGAN_NONAUDIT')
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %1$I.vendor_requirement_type
           SET is_onboarding_required = true,
               berlaku_tipe = 'badan',
               updated_at = now()
         WHERE kode = 'MANAJERIAL'
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.vendor_requirement_type (
            instansi_id, vendor_requirement_group_id, kode, nama, input_type, is_repeatable,
            validity_type, is_onboarding_required, is_counted, default_weight, is_critical,
            perlu_review, berlaku_tipe
        )
        SELECT i.instansi_id, grp.vendor_requirement_group_id, 'KTP', 'KTP', 'form_file', false,
               'NONE', true, true, 1, true, true, 'perorangan'
        FROM %1$I.instansi i
        JOIN %1$I.vendor_requirement_group grp
          ON grp.instansi_id = i.instansi_id AND grp.kode = 'PROFIL'
        ON CONFLICT (instansi_id, kode) DO UPDATE
           SET is_onboarding_required = true,
               is_critical = true,
               berlaku_tipe = 'perorangan',
               input_type = 'form_file',
               perlu_review = true,
               updated_at = now()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.vendor_requirement_type (
            instansi_id, vendor_requirement_group_id, kode, nama, input_type, is_repeatable,
            validity_type, is_onboarding_required, is_counted, default_weight, is_critical,
            perlu_review, berlaku_tipe
        )
        SELECT i.instansi_id, grp.vendor_requirement_group_id, 'KBLI', 'KBLI', 'form', false,
               'NONE', true, true, 1, false, false, 'badan'
        FROM %1$I.instansi i
        JOIN %1$I.vendor_requirement_group grp
          ON grp.instansi_id = i.instansi_id AND grp.kode = 'LEGAL'
        ON CONFLICT (instansi_id, kode) DO UPDATE
           SET is_onboarding_required = true,
               is_critical = false,
               berlaku_tipe = 'badan',
               input_type = 'form',
               perlu_review = false,
               updated_at = now()
    $sql$, v_schema);

    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'vendor_requirement_type'
          AND column_name = 'jenis_dokumen_kode'
    ) THEN
        EXECUTE format($sql$
            UPDATE %1$I.vendor_requirement_type
               SET jenis_dokumen_kode = 'KTP_PERSEORANGAN',
                   updated_at = now()
             WHERE kode = 'KTP'
               AND (jenis_dokumen_kode IS NULL OR jenis_dokumen_kode = '')
        $sql$, v_schema);
    END IF;

    RAISE NOTICE '474: berlaku_tipe, period_key, KTP, KBLI.';
END $$;
