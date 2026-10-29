-- =============================================================================
-- 457 — Katalog kelengkapan penyedia, persyaratan tender, repository berversi
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Setiap tabel baru memakai instansi_id (FK instansi).
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/457_vendor_requirement_repository.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.vendor_requirement_group (
            vendor_requirement_group_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            instansi_id uuid NOT NULL REFERENCES %1$I.instansi (instansi_id),
            kode varchar(32) NOT NULL,
            nama varchar(128) NOT NULL,
            sort_order integer NOT NULL DEFAULT 1,
            is_active boolean NOT NULL DEFAULT true,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_vendor_requirement_group_kode UNIQUE (instansi_id, kode)
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.vendor_requirement_type (
            vendor_requirement_type_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            instansi_id uuid NOT NULL REFERENCES %1$I.instansi (instansi_id),
            vendor_requirement_group_id uuid NOT NULL REFERENCES %1$I.vendor_requirement_group (vendor_requirement_group_id),
            kode varchar(32) NOT NULL,
            nama varchar(160) NOT NULL,
            input_type varchar(16) NOT NULL DEFAULT 'form_file',
            is_repeatable boolean NOT NULL DEFAULT false,
            validity_type varchar(16) NOT NULL DEFAULT 'NONE',
            is_onboarding_required boolean NOT NULL DEFAULT false,
            is_counted boolean NOT NULL DEFAULT true,
            default_weight numeric(8,2) NOT NULL DEFAULT 1,
            is_critical boolean NOT NULL DEFAULT false,
            perlu_review boolean NOT NULL DEFAULT true,
            is_active boolean NOT NULL DEFAULT true,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_vendor_requirement_type_kode UNIQUE (instansi_id, kode),
            CONSTRAINT chk_vendor_requirement_type_input CHECK (input_type IN ('form', 'file', 'form_file')),
            CONSTRAINT chk_vendor_requirement_type_validity CHECK (validity_type IN ('NONE', 'EXPIRY_DATE', 'PERIOD'))
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.tender_requirement_group (
            tender_requirement_group_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            instansi_id uuid NOT NULL REFERENCES %1$I.instansi (instansi_id),
            kode varchar(32) NOT NULL,
            nama varchar(128) NOT NULL,
            sort_order integer NOT NULL DEFAULT 1,
            is_active boolean NOT NULL DEFAULT true,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_tender_requirement_group_kode UNIQUE (instansi_id, kode)
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.tender_requirement_type (
            tender_requirement_type_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            instansi_id uuid NOT NULL REFERENCES %1$I.instansi (instansi_id),
            tender_requirement_group_id uuid NOT NULL REFERENCES %1$I.tender_requirement_group (tender_requirement_group_id),
            kode varchar(32) NOT NULL,
            nama varchar(160) NOT NULL,
            source_mode varchar(24) NOT NULL,
            default_required boolean NOT NULL DEFAULT true,
            submission_envelope varchar(16) NOT NULL DEFAULT 'admin',
            is_active boolean NOT NULL DEFAULT true,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_tender_requirement_type_kode UNIQUE (instansi_id, kode),
            CONSTRAINT chk_tender_requirement_source_mode CHECK (source_mode IN ('profile_only', 'profile_or_upload', 'tender_upload')),
            CONSTRAINT chk_tender_requirement_envelope CHECK (submission_envelope IN ('admin', 'technical', 'financial'))
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.tender_requirement_vendor_map (
            tender_requirement_vendor_map_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            instansi_id uuid NOT NULL REFERENCES %1$I.instansi (instansi_id),
            tender_requirement_type_id uuid NOT NULL REFERENCES %1$I.tender_requirement_type (tender_requirement_type_id),
            vendor_requirement_type_id uuid NOT NULL REFERENCES %1$I.vendor_requirement_type (vendor_requirement_type_id),
            match_operator varchar(16) NOT NULL DEFAULT 'all',
            condition_json jsonb NULL,
            is_active boolean NOT NULL DEFAULT true,
            created_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT uq_tender_requirement_vendor_map UNIQUE (tender_requirement_type_id, vendor_requirement_type_id),
            CONSTRAINT chk_tender_requirement_map_op CHECK (match_operator IN ('all', 'any', 'conditional'))
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.vendor_requirement (
            vendor_requirement_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            instansi_id uuid NOT NULL REFERENCES %1$I.instansi (instansi_id),
            vendor_id uuid NOT NULL REFERENCES %1$I.vendor (vendor_id),
            vendor_requirement_type_id uuid NOT NULL REFERENCES %1$I.vendor_requirement_type (vendor_requirement_type_id),
            instance_key varchar(128) NULL,
            latest_version_id uuid NULL,
            approved_version_id uuid NULL,
            created_by varchar(50) NULL,
            updated_by varchar(50) NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
        )
    $sql$, v_schema);
    EXECUTE format(
        'CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_requirement_once ON %I.vendor_requirement (vendor_id, vendor_requirement_type_id) WHERE instance_key IS NULL',
        v_schema
    );
    EXECUTE format(
        'CREATE UNIQUE INDEX IF NOT EXISTS uq_vendor_requirement_instance ON %I.vendor_requirement (vendor_id, vendor_requirement_type_id, instance_key) WHERE instance_key IS NOT NULL',
        v_schema
    );

    IF to_regclass(format('%I.vendor_dokumen', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            ALTER TABLE %1$I.vendor_dokumen
                ADD COLUMN IF NOT EXISTS vendor_requirement_id uuid NULL,
                ADD COLUMN IF NOT EXISTS requirement_type_id uuid NULL,
                ADD COLUMN IF NOT EXISTS versi integer NOT NULL DEFAULT 1,
                ADD COLUMN IF NOT EXISTS review_status varchar(32) NOT NULL DEFAULT 'draft',
                ADD COLUMN IF NOT EXISTS sumber varchar(16) NOT NULL DEFAULT 'profile'
        $sql$, v_schema);
        EXECUTE format($sql$
            DO $inner$
            BEGIN
                ALTER TABLE %1$I.vendor_dokumen
                    ADD CONSTRAINT chk_vendor_dokumen_review_status
                    CHECK (review_status IN ('draft', 'pending_review', 'approved', 'revision_required', 'rejected'));
            EXCEPTION WHEN duplicate_object THEN NULL;
            END
            $inner$
        $sql$, v_schema);
    END IF;

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.vendor_dokumen_review (
            vendor_dokumen_review_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            instansi_id uuid NOT NULL REFERENCES %1$I.instansi (instansi_id),
            vendor_dokumen_id uuid NOT NULL REFERENCES %1$I.vendor_dokumen (vendor_dokumen_id),
            keputusan varchar(24) NOT NULL,
            catatan text NULL,
            reviewer_user_id varchar(50) NULL,
            decided_at timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT chk_vendor_dokumen_review_keputusan CHECK (keputusan IN ('approve', 'revision', 'reject'))
        )
    $sql$, v_schema);

    IF to_regclass(format('%I.paket_persyaratan', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            ALTER TABLE %1$I.paket_persyaratan
                ADD COLUMN IF NOT EXISTS requirement_type_id uuid NULL,
                ADD COLUMN IF NOT EXISTS source_mode_snapshot varchar(24) NULL
        $sql$, v_schema);
    END IF;

    IF to_regclass(format('%I.bidding_submission_dokumen', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            ALTER TABLE %1$I.bidding_submission_dokumen
                ADD COLUMN IF NOT EXISTS vendor_dokumen_id uuid NULL,
                ADD COLUMN IF NOT EXISTS verifikasi_status_snapshot varchar(32) NULL
        $sql$, v_schema);
    END IF;

    -- Seed katalog per instansi (lewati bila jenis NIB sudah ada).
    EXECUTE format($sql$
        INSERT INTO %1$I.vendor_requirement_group (instansi_id, kode, nama, sort_order)
        SELECT i.instansi_id, g.kode, g.nama, g.sort_order
        FROM %1$I.instansi i
        CROSS JOIN (VALUES
            ('LEGAL', 'Legal', 1),
            ('PAJAK', 'Pajak', 2),
            ('KEUANGAN', 'Keuangan', 3)
        ) AS g(kode, nama, sort_order)
        ON CONFLICT (instansi_id, kode) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.vendor_requirement_type (
            instansi_id, vendor_requirement_group_id, kode, nama, input_type, is_repeatable,
            validity_type, is_onboarding_required, is_counted, default_weight, is_critical, perlu_review
        )
        SELECT i.instansi_id, grp.vendor_requirement_group_id, t.kode, t.nama, t.input_type, t.is_repeatable,
               t.validity_type, t.onboarding, t.counted, t.weight, t.critical, t.review
        FROM %1$I.instansi i
        JOIN %1$I.vendor_requirement_group grp ON grp.instansi_id = i.instansi_id
        JOIN (VALUES
            ('LEGAL', 'NIB', 'NIB', 'form_file', false, 'EXPIRY_DATE', true, true, 1, true, true),
            ('LEGAL', 'NPWP', 'NPWP', 'form', false, 'NONE', true, true, 1, true, true),
            ('LEGAL', 'AKTA_PENDIRIAN', 'Akta Pendirian', 'form_file', false, 'NONE', true, true, 1, true, true),
            ('LEGAL', 'AKTA_PERUBAHAN', 'Akta Perubahan', 'form_file', true, 'NONE', false, true, 1, false, true),
            ('LEGAL', 'IZIN', 'Izin Usaha', 'form_file', true, 'EXPIRY_DATE', false, true, 1, false, true),
            ('PAJAK', 'LAP_PAJAK', 'Laporan Pajak', 'form_file', true, 'PERIOD', false, true, 1, false, true),
            ('KEUANGAN', 'LAP_KEUANGAN', 'Laporan Keuangan', 'form_file', true, 'PERIOD', false, true, 1, false, true)
        ) AS t(group_kode, kode, nama, input_type, is_repeatable, validity_type, onboarding, counted, weight, critical, review)
          ON t.group_kode = grp.kode
        ON CONFLICT (instansi_id, kode) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.tender_requirement_group (instansi_id, kode, nama, sort_order)
        SELECT i.instansi_id, g.kode, g.nama, g.sort_order
        FROM %1$I.instansi i
        CROSS JOIN (VALUES
            ('ADMIN', 'Administrasi', 1),
            ('TEKNIS', 'Teknis', 2),
            ('HARGA', 'Harga', 3)
        ) AS g(kode, nama, sort_order)
        ON CONFLICT (instansi_id, kode) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.tender_requirement_type (
            instansi_id, tender_requirement_group_id, kode, nama, source_mode, default_required, submission_envelope
        )
        SELECT i.instansi_id, grp.tender_requirement_group_id, t.kode, t.nama, t.source_mode, t.wajib, t.envelope
        FROM %1$I.instansi i
        JOIN %1$I.tender_requirement_group grp ON grp.instansi_id = i.instansi_id
        JOIN (VALUES
            ('ADMIN', 'REQ_NIB', 'NIB', 'profile_or_upload', true, 'admin'),
            ('ADMIN', 'REQ_NPWP', 'NPWP', 'profile_only', true, 'admin'),
            ('ADMIN', 'REQ_AKTA', 'Akta Perusahaan', 'profile_or_upload', true, 'admin'),
            ('ADMIN', 'REQ_IZIN', 'Izin Usaha', 'profile_or_upload', false, 'admin'),
            ('ADMIN', 'REQ_PAJAK', 'Laporan Pajak', 'profile_or_upload', false, 'admin'),
            ('ADMIN', 'REQ_LK', 'Laporan Keuangan', 'profile_or_upload', false, 'admin'),
            ('TEKNIS', 'REQ_TEKNIS', 'Penawaran Teknis', 'tender_upload', true, 'technical'),
            ('HARGA', 'REQ_HARGA', 'Penawaran Harga', 'tender_upload', true, 'financial')
        ) AS t(group_kode, kode, nama, source_mode, wajib, envelope)
          ON t.group_kode = grp.kode
        ON CONFLICT (instansi_id, kode) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.tender_requirement_vendor_map (
            instansi_id, tender_requirement_type_id, vendor_requirement_type_id, match_operator
        )
        SELECT tr.instansi_id, tr.tender_requirement_type_id, vr.vendor_requirement_type_id, m.op
        FROM (VALUES
            ('REQ_NIB', 'NIB', 'all'),
            ('REQ_NPWP', 'NPWP', 'all'),
            ('REQ_AKTA', 'AKTA_PENDIRIAN', 'all'),
            ('REQ_AKTA', 'AKTA_PERUBAHAN', 'conditional'),
            ('REQ_IZIN', 'IZIN', 'any'),
            ('REQ_PAJAK', 'LAP_PAJAK', 'any'),
            ('REQ_LK', 'LAP_KEUANGAN', 'any')
        ) AS m(req_kode, ven_kode, op)
        JOIN %1$I.tender_requirement_type tr ON tr.kode = m.req_kode
        JOIN %1$I.vendor_requirement_type vr ON vr.instansi_id = tr.instansi_id AND vr.kode = m.ven_kode
        ON CONFLICT (tender_requirement_type_id, vendor_requirement_type_id) DO NOTHING
    $sql$, v_schema);

    -- Backfill: tiap dokumen lama jadi versi 1 pada instance sendiri.
    IF to_regclass(format('%I.vendor_dokumen', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            INSERT INTO %1$I.vendor_requirement (
                vendor_requirement_id, instansi_id, vendor_id, vendor_requirement_type_id, instance_key, created_by, updated_by
            )
            SELECT gen_random_uuid(), d.instansi_id, d.vendor_id, t.vendor_requirement_type_id, d.vendor_dokumen_id::text, d.created_by, d.updated_by
            FROM %1$I.vendor_dokumen d
            JOIN %1$I.vendor_requirement_type t
              ON t.instansi_id = d.instansi_id
             AND t.kode = CASE COALESCE(d.vendor_dokumen_kategori, 'izin')
                    WHEN 'nib' THEN 'NIB'
                    WHEN 'akta' THEN 'AKTA_PENDIRIAN'
                    WHEN 'pajak' THEN 'LAP_PAJAK'
                    WHEN 'keuangan' THEN 'LAP_KEUANGAN'
                    ELSE 'IZIN'
                 END
            WHERE d.vendor_requirement_id IS NULL
              AND NOT EXISTS (
                    SELECT 1 FROM %1$I.vendor_requirement r
                    WHERE r.instance_key = d.vendor_dokumen_id::text
              )
        $sql$, v_schema);

        EXECUTE format($sql$
            UPDATE %1$I.vendor_dokumen d
            SET vendor_requirement_id = r.vendor_requirement_id,
                requirement_type_id = r.vendor_requirement_type_id,
                versi = 1,
                review_status = CASE
                    WHEN v.vendor_status IN ('active', 'deactivated', 'blacklisted') THEN 'approved'
                    WHEN v.vendor_status = 'pending' THEN 'pending_review'
                    ELSE 'draft'
                END,
                sumber = COALESCE(NULLIF(d.sumber, ''), 'profile')
            FROM %1$I.vendor_requirement r
            JOIN %1$I.vendor v ON v.vendor_id = r.vendor_id
            WHERE r.instance_key = d.vendor_dokumen_id::text
              AND d.vendor_requirement_id IS NULL
        $sql$, v_schema);

        EXECUTE format($sql$
            UPDATE %1$I.vendor_requirement r
            SET latest_version_id = d.vendor_dokumen_id,
                approved_version_id = CASE WHEN d.review_status = 'approved' THEN d.vendor_dokumen_id ELSE r.approved_version_id END
            FROM %1$I.vendor_dokumen d
            WHERE d.vendor_requirement_id = r.vendor_requirement_id
              AND r.latest_version_id IS NULL
        $sql$, v_schema);
    END IF;

    RAISE NOTICE '457: katalog kelengkapan dan repository versi siap di schema %.', v_schema;
END $$;
