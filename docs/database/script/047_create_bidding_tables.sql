-- =============================================================================
-- 047 — DDL domain: tabel bidding + lelang eProcurement (Plan 11 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: bidding_ronde, bidding_ronde_peserta, bidding_submission,
--           bidding_submission_dokumen, lelang, lelang_bid
--
-- BUKAN milik skrip ini: bidding_tipe_ronde (sudah di 030 — FK saja)
--
-- Catatan: lelang / lelang_bid = stub DDL Fase 3 (Reverse Auction FSD-5.7)
--          tahap terkait: e_bidding (ronde); reverse_auction (lelang Fase 3)
--
-- Prasyarat: fw_users + paket_tahap (042) + vendor (034) + bidding_tipe_ronde (030)
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint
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

    IF to_regclass(format('%I.paket_tahap', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket_tahap tidak ditemukan. Jalankan skrip 042 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.vendor', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.vendor tidak ditemukan. Jalankan skrip 034 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.bidding_tipe_ronde', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.bidding_tipe_ronde tidak ditemukan. Jalankan skrip 030 terlebih dahulu.', v_schema;
    END IF;

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_bidding_pk_audit(p_schema text, p_table text, p_pk text)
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_bidding_add_fk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_bidding_add_chk(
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

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_bidding_add_uq(
        p_schema text,
        p_table text,
        p_conname text,
        p_cols text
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
                'ALTER TABLE %I.%I ADD CONSTRAINT %I UNIQUE (%s)',
                p_schema, p_table, p_conname, p_cols
            );
        END IF;
    END
    $fn$;
    $create$;

    -- ── bidding_ronde ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.bidding_ronde (
            bidding_ronde_id                      UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                             UUID NOT NULL,
            paket_tahap_id                        UUID NOT NULL,
            bidding_ronde_urutan                  INTEGER NOT NULL,
            bidding_ronde_label                   VARCHAR(255) NOT NULL,
            bidding_tipe_ronde_id                 UUID NOT NULL,
            bidding_ronde_wajib_dokumen           BOOLEAN NOT NULL DEFAULT false,
            bidding_ronde_wajib_harga             BOOLEAN NOT NULL DEFAULT false,
            bidding_ronde_ceiling_otomatis        BOOLEAN NOT NULL DEFAULT false,
            bidding_ronde_wajib_perbaikan_harga   BOOLEAN NOT NULL DEFAULT false,
            bidding_ronde_mulai                   TIMESTAMPTZ NULL,
            bidding_ronde_selesai                 TIMESTAMPTZ NULL,
            bidding_ronde_status                  VARCHAR(16) NOT NULL DEFAULT 'draft',
            created_by                            VARCHAR(50) NULL,
            updated_by                            VARCHAR(50) NULL,
            approved_by                           VARCHAR(50) NULL,
            created_at                            TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                            TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── bidding_ronde_peserta ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.bidding_ronde_peserta (
            bidding_ronde_peserta_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                      UUID NOT NULL,
            bidding_ronde_id               UUID NOT NULL,
            vendor_id                      UUID NOT NULL,
            bidding_ronde_peserta_status   VARCHAR(16) NOT NULL DEFAULT 'included',
            created_by                     VARCHAR(50) NULL,
            updated_by                     VARCHAR(50) NULL,
            created_at                     TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                     TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── bidding_submission ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.bidding_submission (
            bidding_submission_id              UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                          UUID NOT NULL,
            bidding_ronde_id                   UUID NOT NULL,
            vendor_id                          UUID NOT NULL,
            bidding_submission_harga           NUMERIC(18,2) NULL,
            bidding_submission_tkdn            NUMERIC(6,2) NULL,
            bidding_submission_disegel         BOOLEAN NOT NULL DEFAULT true,
            bidding_submission_dikirim_pada    TIMESTAMPTZ NULL DEFAULT now(),
            created_by                         VARCHAR(50) NULL,
            updated_by                         VARCHAR(50) NULL,
            approved_by                        VARCHAR(50) NULL,
            created_at                         TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                         TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── bidding_submission_dokumen ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.bidding_submission_dokumen (
            bidding_submission_dokumen_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                         UUID NOT NULL,
            bidding_submission_id             UUID NOT NULL,
            bidding_submission_dokumen_jenis  VARCHAR(64) NOT NULL,
            bidding_submission_dokumen_url    TEXT NOT NULL,
            created_by                        VARCHAR(50) NULL,
            updated_by                        VARCHAR(50) NULL,
            created_at                        TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                        TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── lelang (Fase 3 Reverse Auction) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.lelang (
            lelang_id                    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                    UUID NOT NULL,
            paket_tahap_id               UUID NOT NULL,
            lelang_format                VARCHAR(32) NOT NULL DEFAULT 'english',
            lelang_harga_pembuka         NUMERIC(18,2) NOT NULL,
            lelang_harga_reserve         NUMERIC(18,2) NULL,
            lelang_penurunan_tipe        VARCHAR(16) NOT NULL,
            lelang_penurunan_minimal     NUMERIC(18,4) NOT NULL,
            lelang_mulai                 TIMESTAMPTZ NULL,
            lelang_selesai_terjadwal     TIMESTAMPTZ NULL,
            lelang_selesai_aktual        TIMESTAMPTZ NULL,
            lelang_perpanjangan_menit    INTEGER NOT NULL DEFAULT 0,
            lelang_mode_visibilitas      VARCHAR(32) NOT NULL DEFAULT 'rank_saja',
            lelang_status                VARCHAR(16) NOT NULL DEFAULT 'scheduled',
            created_by                   VARCHAR(50) NULL,
            updated_by                   VARCHAR(50) NULL,
            approved_by                  VARCHAR(50) NULL,
            created_at                   TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                   TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── lelang_bid (Fase 3) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.lelang_bid (
            lelang_bid_id                    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                        UUID NOT NULL,
            lelang_id                        UUID NOT NULL,
            vendor_id                        UUID NOT NULL,
            lelang_bid_harga                 NUMERIC(18,2) NOT NULL,
            lelang_bid_rank                  INTEGER NULL,
            lelang_bid_waktu                 TIMESTAMPTZ NOT NULL DEFAULT now(),
            lelang_bid_memicu_perpanjangan   BOOLEAN NOT NULL DEFAULT false,
            created_by                       VARCHAR(50) NULL,
            updated_by                       VARCHAR(50) NULL,
            created_at                       TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                       TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    PERFORM pg_temp.eproc_bidding_pk_audit(v_schema, 'bidding_ronde', 'bidding_ronde_id');
    PERFORM pg_temp.eproc_bidding_pk_audit(v_schema, 'bidding_ronde_peserta', 'bidding_ronde_peserta_id');
    PERFORM pg_temp.eproc_bidding_pk_audit(v_schema, 'bidding_submission', 'bidding_submission_id');
    PERFORM pg_temp.eproc_bidding_pk_audit(v_schema, 'bidding_submission_dokumen', 'bidding_submission_dokumen_id');
    PERFORM pg_temp.eproc_bidding_pk_audit(v_schema, 'lelang', 'lelang_id');
    PERFORM pg_temp.eproc_bidding_pk_audit(v_schema, 'lelang_bid', 'lelang_bid_id');

    PERFORM pg_temp.eproc_bidding_add_fk(v_schema, 'bidding_ronde', 'fk_bidding_ronde_paket_tahap',
        'paket_tahap_id', 'paket_tahap', 'paket_tahap_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_bidding_add_fk(v_schema, 'bidding_ronde', 'fk_bidding_ronde_tipe',
        'bidding_tipe_ronde_id', 'bidding_tipe_ronde', 'bidding_tipe_ronde_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_bidding_add_fk(v_schema, 'bidding_ronde_peserta', 'fk_bidding_ronde_peserta_ronde',
        'bidding_ronde_id', 'bidding_ronde', 'bidding_ronde_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_bidding_add_fk(v_schema, 'bidding_ronde_peserta', 'fk_bidding_ronde_peserta_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_bidding_add_fk(v_schema, 'bidding_submission', 'fk_bidding_submission_ronde',
        'bidding_ronde_id', 'bidding_ronde', 'bidding_ronde_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_bidding_add_fk(v_schema, 'bidding_submission', 'fk_bidding_submission_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_bidding_add_fk(v_schema, 'bidding_submission_dokumen', 'fk_bidding_sub_dok_submission',
        'bidding_submission_id', 'bidding_submission', 'bidding_submission_id', 'ON DELETE CASCADE');

    PERFORM pg_temp.eproc_bidding_add_fk(v_schema, 'lelang', 'fk_lelang_paket_tahap',
        'paket_tahap_id', 'paket_tahap', 'paket_tahap_id', 'ON DELETE CASCADE');

    PERFORM pg_temp.eproc_bidding_add_fk(v_schema, 'lelang_bid', 'fk_lelang_bid_lelang',
        'lelang_id', 'lelang', 'lelang_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_bidding_add_fk(v_schema, 'lelang_bid', 'fk_lelang_bid_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'bidding_ronde', 'chk_bidding_ronde_status',
        $expr$bidding_ronde_status IN ('draft', 'ongoing', 'closed')$expr$);
    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'bidding_ronde', 'chk_bidding_ronde_urutan',
        $expr$bidding_ronde_urutan >= 1$expr$);

    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'bidding_ronde_peserta', 'chk_bidding_ronde_peserta_status',
        $expr$bidding_ronde_peserta_status IN ('included', 'excluded', 'withdrawn')$expr$);

    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'bidding_submission', 'chk_bidding_submission_harga',
        $expr$bidding_submission_harga IS NULL OR bidding_submission_harga >= 0$expr$);
    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'bidding_submission', 'chk_bidding_submission_tkdn',
        $expr$bidding_submission_tkdn IS NULL OR (bidding_submission_tkdn >= 0 AND bidding_submission_tkdn <= 100)$expr$);

    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'lelang', 'chk_lelang_format',
        $expr$lelang_format IN ('english', 'japanese', 'sealed_bid', 'vickrey')$expr$);
    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'lelang', 'chk_lelang_penurunan_tipe',
        $expr$lelang_penurunan_tipe IN ('nominal', 'persentase')$expr$);
    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'lelang', 'chk_lelang_mode_visibilitas',
        $expr$lelang_mode_visibilitas IN ('harga_penuh', 'rank_saja', 'anonim')$expr$);
    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'lelang', 'chk_lelang_status',
        $expr$lelang_status IN ('scheduled', 'ongoing', 'closed')$expr$);
    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'lelang', 'chk_lelang_harga_pembuka',
        $expr$lelang_harga_pembuka >= 0$expr$);
    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'lelang', 'chk_lelang_perpanjangan',
        $expr$lelang_perpanjangan_menit >= 0$expr$);

    PERFORM pg_temp.eproc_bidding_add_chk(v_schema, 'lelang_bid', 'chk_lelang_bid_harga',
        $expr$lelang_bid_harga >= 0$expr$);

    PERFORM pg_temp.eproc_bidding_add_uq(v_schema, 'bidding_ronde', 'uq_bidding_ronde_tahap_urutan',
        'paket_tahap_id, bidding_ronde_urutan');
    PERFORM pg_temp.eproc_bidding_add_uq(v_schema, 'bidding_ronde_peserta', 'uq_bidding_ronde_peserta_ronde_vendor',
        'bidding_ronde_id, vendor_id');
    PERFORM pg_temp.eproc_bidding_add_uq(v_schema, 'bidding_submission', 'uq_bidding_submission_ronde_vendor',
        'bidding_ronde_id, vendor_id');
    PERFORM pg_temp.eproc_bidding_add_uq(v_schema, 'lelang', 'uq_lelang_paket_tahap',
        'paket_tahap_id');

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_bidding_ronde_paket_tahap
            ON %I.bidding_ronde (paket_tahap_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_bidding_ronde_tenant
            ON %I.bidding_ronde (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_bidding_ronde_status
            ON %I.bidding_ronde (bidding_ronde_status) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_bidding_ronde_peserta_ronde
            ON %I.bidding_ronde_peserta (bidding_ronde_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_bidding_submission_ronde
            ON %I.bidding_submission (bidding_ronde_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_bidding_submission_vendor
            ON %I.bidding_submission (vendor_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_bidding_sub_dok_submission
            ON %I.bidding_submission_dokumen (bidding_submission_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_lelang_tenant
            ON %I.lelang (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_lelang_bid_lelang
            ON %I.lelang_bid (lelang_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_lelang_bid_vendor
            ON %I.lelang_bid (vendor_id) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.bidding_ronde IS
            'Ronde e-Bidding dinamis per paket_tahap. Modul: eproc-bidding (Plan 11).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.bidding_ronde.bidding_ronde_status IS
            'draft | ongoing | closed.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.bidding_ronde_peserta IS
            'Filter peserta per ronde (included/excluded/withdrawn).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.bidding_submission IS
            'Submission vendor per ronde; harga sealed hingga ronde ditutup.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.bidding_submission_dokumen IS
            'Lampiran dokumen submission e-Bidding.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.lelang IS
            'Konfigurasi Reverse Auction per paket_tahap. DDL Fase 3 — runtime stub di Task 2.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.lelang_bid IS
            'Bid vendor pada lelang. DDL Fase 3.' $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL tabel bidding/lelang eProcurement diterapkan di schema %.', v_schema;
END $$;
