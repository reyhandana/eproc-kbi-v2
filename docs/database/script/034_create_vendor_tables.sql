-- =============================================================================
-- 034 — DDL domain: tabel vendor eProcurement (Plan 05 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: vendor, vendor_detail, vendor_user, vendor_dokumen,
--           vendor_verifikasi, vendor_blacklist, vendor_skor,
--           vendor_tiket, vendor_riwayat
--
-- Catatan: paket_id di vendor_skor / vendor_riwayat = UUID nullable TANPA FK
--          (tabel paket belum ada — Plan 09)
--
-- Prasyarat: schema + tabel fw_users dari snapshot framework
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint sebelum ADD
-- Eksekusi manual user — jangan dijalankan oleh agent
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

    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    -- Helper: PK + FK audit ke fw_users
    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_vendor_pk_audit(p_schema text, p_table text, p_pk text)
    RETURNS void
    LANGUAGE plpgsql
    AS $fn$
    DECLARE
        v_rel oid;
        v_con text;
        v_col text;
    BEGIN
        v_rel := to_regclass(format('%I.%I', p_schema, p_table));
        IF v_rel IS NULL THEN
            RAISE EXCEPTION 'Tabel %.% tidak ditemukan.', p_schema, p_table;
        END IF;

        v_con := 'pk_' || p_table;
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = v_con AND conrelid = v_rel
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.%I ADD CONSTRAINT %I PRIMARY KEY (%I)',
                p_schema, p_table, v_con, p_pk
            );
        END IF;

        FOREACH v_col IN ARRAY ARRAY['created_by', 'updated_by', 'approved_by']
        LOOP
            -- Lewati bila kolom tidak ada (mis. vendor_detail tanpa created_by)
            IF NOT EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = p_schema
                  AND table_name = p_table
                  AND column_name = v_col
            ) THEN
                CONTINUE;
            END IF;

            v_con := 'fk_' || p_table || '_' || v_col;
            IF NOT EXISTS (
                SELECT 1 FROM pg_constraint WHERE conname = v_con AND conrelid = v_rel
            ) THEN
                EXECUTE format(
                    'ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
                    p_schema, p_table, v_con, v_col, p_schema
                );
            END IF;
        END LOOP;
    END
    $fn$;
    $create$;

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_vendor_add_fk(
        p_schema text,
        p_table text,
        p_conname text,
        p_cols text,
        p_ref_table text,
        p_ref_cols text,
        p_on_delete text
    )
    RETURNS void
    LANGUAGE plpgsql
    AS $fn$
    DECLARE
        v_rel oid;
    BEGIN
        v_rel := to_regclass(format('%I.%I', p_schema, p_table));
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = p_conname AND conrelid = v_rel
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.%I ADD CONSTRAINT %I FOREIGN KEY (%s) REFERENCES %I.%I (%s) %s ON UPDATE CASCADE',
                p_schema, p_table, p_conname, p_cols, p_schema, p_ref_table, p_ref_cols, p_on_delete
            );
        END IF;
    END
    $fn$;
    $create$;

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_vendor_add_chk(
        p_schema text,
        p_table text,
        p_conname text,
        p_expr text
    )
    RETURNS void
    LANGUAGE plpgsql
    AS $fn$
    DECLARE
        v_rel oid;
    BEGIN
        v_rel := to_regclass(format('%I.%I', p_schema, p_table));
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = p_conname AND conrelid = v_rel
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.%I ADD CONSTRAINT %I CHECK (%s)',
                p_schema, p_table, p_conname, p_expr
            );
        END IF;
    END
    $fn$;
    $create$;

    -- ── vendor ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.vendor (
            vendor_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id          UUID NOT NULL,
            vendor_nama        VARCHAR(255) NOT NULL,
            vendor_npwp        VARCHAR(32) NULL,
            vendor_alamat      TEXT NULL,
            vendor_kategori    VARCHAR(64)[] NULL,
            vendor_status      VARCHAR(32) NOT NULL DEFAULT 'draft',
            vendor_rating_rata NUMERIC(5,2) NULL,
            created_by         VARCHAR(50) NULL,
            updated_by         VARCHAR(50) NULL,
            approved_by        VARCHAR(50) NULL,
            created_at         TIMESTAMPTZ NULL DEFAULT now(),
            updated_at         TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── vendor_detail (1:1) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_detail (
            vendor_id               UUID NOT NULL,
            tenant_id               UUID NOT NULL,
            vendor_nib              VARCHAR(64) NULL,
            vendor_akta_url         TEXT NULL,
            vendor_pengurus         JSONB NULL,
            vendor_rekening_bank    VARCHAR(255) NULL,
            vendor_kbli             VARCHAR(32)[] NULL,
            vendor_bidang_usaha     VARCHAR(255) NULL,
            vendor_wilayah_layanan  VARCHAR(255) NULL,
            created_by              VARCHAR(50) NULL,
            updated_by              VARCHAR(50) NULL,
            approved_by             VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NULL DEFAULT now(),
            updated_at              TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── vendor_user ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_user (
            vendor_user_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id          UUID NOT NULL,
            vendor_id          UUID NOT NULL,
            user_id            VARCHAR(50) NOT NULL,
            vendor_user_peran  VARCHAR(16) NOT NULL DEFAULT 'pic',
            vendor_user_utama  BOOLEAN NOT NULL DEFAULT true,
            created_by         VARCHAR(50) NULL,
            updated_by         VARCHAR(50) NULL,
            approved_by        VARCHAR(50) NULL,
            created_at         TIMESTAMPTZ NULL DEFAULT now(),
            updated_at         TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── vendor_dokumen ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_dokumen (
            vendor_dokumen_id            UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                    UUID NOT NULL,
            vendor_id                    UUID NOT NULL,
            vendor_dokumen_jenis         VARCHAR(64) NOT NULL,
            vendor_dokumen_url           TEXT NOT NULL,
            vendor_dokumen_berlaku_sampai DATE NULL,
            created_by                   VARCHAR(50) NULL,
            updated_by                   VARCHAR(50) NULL,
            approved_by                  VARCHAR(50) NULL,
            created_at                   TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                   TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── vendor_verifikasi ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_verifikasi (
            vendor_verifikasi_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                UUID NOT NULL,
            vendor_id                UUID NOT NULL,
            vendor_verifikasi_model  VARCHAR(32) NOT NULL,
            vendor_verifikasi_status VARCHAR(32) NOT NULL,
            vendor_verifikasi_alasan TEXT NULL,
            created_by               VARCHAR(50) NULL,
            updated_by               VARCHAR(50) NULL,
            approved_by              VARCHAR(50) NULL,
            created_at               TIMESTAMPTZ NULL DEFAULT now(),
            updated_at               TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── vendor_blacklist ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_blacklist (
            vendor_blacklist_id      UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                UUID NOT NULL,
            vendor_id                UUID NOT NULL,
            vendor_blacklist_alasan  TEXT NOT NULL,
            vendor_blacklist_mulai   DATE NOT NULL,
            vendor_blacklist_selesai DATE NULL,
            vendor_blacklist_status  VARCHAR(32) NOT NULL DEFAULT 'active',
            created_by               VARCHAR(50) NULL,
            updated_by               VARCHAR(50) NULL,
            approved_by              VARCHAR(50) NULL,
            created_at               TIMESTAMPTZ NULL DEFAULT now(),
            updated_at               TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── vendor_skor (paket_id tanpa FK — Plan 09) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_skor (
            vendor_skor_id        UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id             UUID NOT NULL,
            vendor_id             UUID NOT NULL,
            paket_id              UUID NULL,
            vendor_skor_indikator JSONB NOT NULL DEFAULT '{}'::jsonb,
            vendor_skor_predikat  VARCHAR(64) NULL,
            created_by            VARCHAR(50) NULL,
            updated_by            VARCHAR(50) NULL,
            approved_by           VARCHAR(50) NULL,
            created_at            TIMESTAMPTZ NULL DEFAULT now(),
            updated_at            TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── vendor_tiket ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_tiket (
            vendor_tiket_id        UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id              UUID NOT NULL,
            vendor_id              UUID NOT NULL,
            vendor_tiket_judul     VARCHAR(255) NOT NULL,
            vendor_tiket_deskripsi TEXT NOT NULL,
            vendor_tiket_status    VARCHAR(32) NOT NULL DEFAULT 'open',
            created_by             VARCHAR(50) NULL,
            updated_by             VARCHAR(50) NULL,
            approved_by            VARCHAR(50) NULL,
            created_at             TIMESTAMPTZ NULL DEFAULT now(),
            updated_at             TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── vendor_riwayat (paket_id tanpa FK — Plan 09) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.vendor_riwayat (
            vendor_riwayat_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            vendor_id               UUID NOT NULL,
            paket_id                UUID NULL,
            vendor_riwayat_kejadian VARCHAR(128) NOT NULL,
            vendor_riwayat_catatan  TEXT NULL,
            created_by              VARCHAR(50) NULL,
            updated_by              VARCHAR(50) NULL,
            approved_by             VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NULL DEFAULT now(),
            updated_at              TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- PK + audit FK
    PERFORM pg_temp.eproc_vendor_pk_audit(v_schema, 'vendor', 'vendor_id');
    PERFORM pg_temp.eproc_vendor_pk_audit(v_schema, 'vendor_detail', 'vendor_id');
    PERFORM pg_temp.eproc_vendor_pk_audit(v_schema, 'vendor_user', 'vendor_user_id');
    PERFORM pg_temp.eproc_vendor_pk_audit(v_schema, 'vendor_dokumen', 'vendor_dokumen_id');
    PERFORM pg_temp.eproc_vendor_pk_audit(v_schema, 'vendor_verifikasi', 'vendor_verifikasi_id');
    PERFORM pg_temp.eproc_vendor_pk_audit(v_schema, 'vendor_blacklist', 'vendor_blacklist_id');
    PERFORM pg_temp.eproc_vendor_pk_audit(v_schema, 'vendor_skor', 'vendor_skor_id');
    PERFORM pg_temp.eproc_vendor_pk_audit(v_schema, 'vendor_tiket', 'vendor_tiket_id');
    PERFORM pg_temp.eproc_vendor_pk_audit(v_schema, 'vendor_riwayat', 'vendor_riwayat_id');

    -- FK domain
    PERFORM pg_temp.eproc_vendor_add_fk(v_schema, 'vendor_detail', 'fk_vendor_detail_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_vendor_add_fk(v_schema, 'vendor_user', 'fk_vendor_user_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_vendor_add_fk(v_schema, 'vendor_user', 'fk_vendor_user_user',
        'user_id', 'fw_users', 'user_id', 'ON DELETE RESTRICT');
    PERFORM pg_temp.eproc_vendor_add_fk(v_schema, 'vendor_dokumen', 'fk_vendor_dokumen_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_vendor_add_fk(v_schema, 'vendor_verifikasi', 'fk_vendor_verifikasi_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_vendor_add_fk(v_schema, 'vendor_blacklist', 'fk_vendor_blacklist_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_vendor_add_fk(v_schema, 'vendor_skor', 'fk_vendor_skor_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_vendor_add_fk(v_schema, 'vendor_tiket', 'fk_vendor_tiket_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_vendor_add_fk(v_schema, 'vendor_riwayat', 'fk_vendor_riwayat_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE CASCADE');

    -- CHECK
    PERFORM pg_temp.eproc_vendor_add_chk(v_schema, 'vendor', 'chk_vendor_status',
        $expr$vendor_status IN ('draft', 'pending', 'active', 'rejected', 'blacklisted', 'deactivated')$expr$);
    PERFORM pg_temp.eproc_vendor_add_chk(v_schema, 'vendor_user', 'chk_vendor_user_peran',
        $expr$vendor_user_peran IN ('pic', 'staff')$expr$);
    PERFORM pg_temp.eproc_vendor_add_chk(v_schema, 'vendor_verifikasi', 'chk_vendor_verifikasi_model',
        $expr$vendor_verifikasi_model IN ('drt_simple', 'compliance_review', 'staged_onboarding')$expr$);
    PERFORM pg_temp.eproc_vendor_add_chk(v_schema, 'vendor_verifikasi', 'chk_vendor_verifikasi_status',
        $expr$vendor_verifikasi_status IN ('pending', 'approved', 'rejected', 'in_review', 'correction')$expr$);
    PERFORM pg_temp.eproc_vendor_add_chk(v_schema, 'vendor_blacklist', 'chk_vendor_blacklist_status',
        $expr$vendor_blacklist_status IN ('active', 'expired', 'revoked', 'pending_approval')$expr$);
    PERFORM pg_temp.eproc_vendor_add_chk(v_schema, 'vendor_tiket', 'chk_vendor_tiket_status',
        $expr$vendor_tiket_status IN ('open', 'in_progress', 'resolved', 'closed')$expr$);

    -- Unique + index
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_vendor_tenant_npwp
            ON %I.vendor (tenant_id, vendor_npwp)
            WHERE vendor_npwp IS NOT NULL $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_tenant_status
            ON %I.vendor (tenant_id, vendor_status) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_vendor_user_vendor_user
            ON %I.vendor_user (vendor_id, user_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_user_user_id
            ON %I.vendor_user (user_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_user_tenant
            ON %I.vendor_user (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_dokumen_vendor
            ON %I.vendor_dokumen (vendor_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_verifikasi_vendor
            ON %I.vendor_verifikasi (vendor_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_blacklist_vendor
            ON %I.vendor_blacklist (vendor_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_skor_vendor
            ON %I.vendor_skor (vendor_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_skor_paket
            ON %I.vendor_skor (paket_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_tiket_vendor
            ON %I.vendor_tiket (vendor_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_riwayat_vendor
            ON %I.vendor_riwayat (vendor_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_riwayat_paket
            ON %I.vendor_riwayat (paket_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_vendor_detail_tenant
            ON %I.vendor_detail (tenant_id) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.vendor IS
            'Entitas penyedia eProcurement; status draft|pending|active|rejected|blacklisted|deactivated. Modul: eproc-vendor.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.vendor_user IS
            'Penghubung fw_users ↔ vendor; UNIQUE (vendor_id, user_id). Own-data resolve lewat user_id.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.vendor_skor.paket_id IS
            'UUID nullable tanpa FK ke paket (tabel belum ada — Plan 09).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.vendor_riwayat.paket_id IS
            'UUID nullable tanpa FK ke paket (tabel belum ada — Plan 09).' $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL tabel vendor eProcurement diterapkan di schema %.', v_schema;
END $$;
