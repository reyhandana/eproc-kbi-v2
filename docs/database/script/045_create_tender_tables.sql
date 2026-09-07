-- =============================================================================
-- 045 — DDL domain: tabel tender eProcurement (Plan 10 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: tender_undangan, aanwijzing, aanwijzing_presensi,
--           aanwijzing_tanya_jawab, beauty_contest
-- ALTER: paket_detail.paket_kbli VARCHAR(32)[] NULL (filter apply terbuka)
--
-- Catatan: tender_undangan = perluasan MVP (bukan katalog Tech Spec §6.1 lama)
--          1 aanwijzing per paket_tahap (UNIQUE paket_tahap_id)
--          tanpa bidding_* / lelang (milik eproc-bidding)
--
-- Prasyarat: fw_users + paket/paket_detail/paket_tahap (042) + vendor (034)
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint / cek kolom sebelum ADD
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

    IF to_regclass(format('%I.paket', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket tidak ditemukan. Jalankan skrip 042 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.paket_detail', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket_detail tidak ditemukan. Jalankan skrip 042 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.paket_tahap', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket_tahap tidak ditemukan. Jalankan skrip 042 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.vendor', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.vendor tidak ditemukan. Jalankan skrip 034 terlebih dahulu.', v_schema;
    END IF;

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_tender_pk_audit(p_schema text, p_table text, p_pk text)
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_tender_add_fk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_tender_add_chk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_tender_add_uq(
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

    -- ── tender_undangan (perluasan MVP) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.tender_undangan (
            tender_undangan_id              UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                       UUID NOT NULL,
            paket_id                        UUID NOT NULL,
            vendor_id                       UUID NOT NULL,
            tender_undangan_sumber          VARCHAR(16) NOT NULL,
            tender_undangan_diundang_pada  TIMESTAMPTZ NULL DEFAULT now(),
            created_by                      VARCHAR(50) NULL,
            updated_by                      VARCHAR(50) NULL,
            approved_by                     VARCHAR(50) NULL,
            created_at                      TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                      TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── aanwijzing (1 meeting per paket_tahap) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.aanwijzing (
            aanwijzing_id           UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            paket_tahap_id          UUID NOT NULL,
            aanwijzing_jadwal       TIMESTAMPTZ NULL,
            aanwijzing_lokasi       VARCHAR(255) NULL,
            aanwijzing_notulen_url  TEXT NULL,
            created_by              VARCHAR(50) NULL,
            updated_by              VARCHAR(50) NULL,
            approved_by             VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NULL DEFAULT now(),
            updated_at              TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── aanwijzing_presensi ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.aanwijzing_presensi (
            aanwijzing_presensi_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            aanwijzing_id              UUID NOT NULL,
            vendor_id                  UUID NOT NULL,
            aanwijzing_presensi_hadir  BOOLEAN NOT NULL DEFAULT false,
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── aanwijzing_tanya_jawab ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.aanwijzing_tanya_jawab (
            aanwijzing_tanya_jawab_id  UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            aanwijzing_id              UUID NOT NULL,
            vendor_id                  UUID NOT NULL,
            aanwijzing_pertanyaan      TEXT NOT NULL,
            aanwijzing_jawaban         TEXT NULL,
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            approved_by                VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── beauty_contest ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.beauty_contest (
            beauty_contest_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            paket_tahap_id          UUID NOT NULL,
            vendor_id               UUID NOT NULL,
            beauty_contest_jadwal   TIMESTAMPTZ NULL,
            beauty_contest_skor     NUMERIC(10,2) NULL,
            beauty_contest_catatan  TEXT NULL,
            created_by              VARCHAR(50) NULL,
            updated_by              VARCHAR(50) NULL,
            approved_by             VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NULL DEFAULT now(),
            updated_at              TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── ALTER paket_detail.paket_kbli (idempotent) ──
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'paket_detail'
          AND column_name = 'paket_kbli'
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_detail ADD COLUMN paket_kbli VARCHAR(32)[] NULL',
            v_schema
        );
    END IF;

    PERFORM pg_temp.eproc_tender_pk_audit(v_schema, 'tender_undangan', 'tender_undangan_id');
    PERFORM pg_temp.eproc_tender_pk_audit(v_schema, 'aanwijzing', 'aanwijzing_id');
    PERFORM pg_temp.eproc_tender_pk_audit(v_schema, 'aanwijzing_presensi', 'aanwijzing_presensi_id');
    PERFORM pg_temp.eproc_tender_pk_audit(v_schema, 'aanwijzing_tanya_jawab', 'aanwijzing_tanya_jawab_id');
    PERFORM pg_temp.eproc_tender_pk_audit(v_schema, 'beauty_contest', 'beauty_contest_id');

    PERFORM pg_temp.eproc_tender_add_fk(v_schema, 'tender_undangan', 'fk_tender_undangan_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_tender_add_fk(v_schema, 'tender_undangan', 'fk_tender_undangan_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_tender_add_fk(v_schema, 'aanwijzing', 'fk_aanwijzing_paket_tahap',
        'paket_tahap_id', 'paket_tahap', 'paket_tahap_id', 'ON DELETE CASCADE');

    PERFORM pg_temp.eproc_tender_add_fk(v_schema, 'aanwijzing_presensi', 'fk_aanwijzing_presensi_aanwijzing',
        'aanwijzing_id', 'aanwijzing', 'aanwijzing_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_tender_add_fk(v_schema, 'aanwijzing_presensi', 'fk_aanwijzing_presensi_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_tender_add_fk(v_schema, 'aanwijzing_tanya_jawab', 'fk_aanwijzing_tj_aanwijzing',
        'aanwijzing_id', 'aanwijzing', 'aanwijzing_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_tender_add_fk(v_schema, 'aanwijzing_tanya_jawab', 'fk_aanwijzing_tj_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_tender_add_fk(v_schema, 'beauty_contest', 'fk_beauty_contest_paket_tahap',
        'paket_tahap_id', 'paket_tahap', 'paket_tahap_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_tender_add_fk(v_schema, 'beauty_contest', 'fk_beauty_contest_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_tender_add_chk(v_schema, 'tender_undangan', 'chk_tender_undangan_sumber',
        $expr$tender_undangan_sumber IN ('undangan', 'apply')$expr$);

    PERFORM pg_temp.eproc_tender_add_chk(v_schema, 'beauty_contest', 'chk_beauty_contest_skor',
        $expr$beauty_contest_skor IS NULL OR beauty_contest_skor >= 0$expr$);

    PERFORM pg_temp.eproc_tender_add_uq(v_schema, 'tender_undangan', 'uq_tender_undangan_paket_vendor',
        'paket_id, vendor_id');
    PERFORM pg_temp.eproc_tender_add_uq(v_schema, 'aanwijzing', 'uq_aanwijzing_paket_tahap',
        'paket_tahap_id');
    PERFORM pg_temp.eproc_tender_add_uq(v_schema, 'aanwijzing_presensi', 'uq_aanwijzing_presensi_meeting_vendor',
        'aanwijzing_id, vendor_id');
    PERFORM pg_temp.eproc_tender_add_uq(v_schema, 'beauty_contest', 'uq_beauty_contest_tahap_vendor',
        'paket_tahap_id, vendor_id');

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_tender_undangan_paket
            ON %I.tender_undangan (paket_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_tender_undangan_vendor
            ON %I.tender_undangan (vendor_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_tender_undangan_tenant
            ON %I.tender_undangan (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_aanwijzing_tenant
            ON %I.aanwijzing (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_aanwijzing_presensi_aanwijzing
            ON %I.aanwijzing_presensi (aanwijzing_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_aanwijzing_tj_aanwijzing
            ON %I.aanwijzing_tanya_jawab (aanwijzing_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_beauty_contest_paket_tahap
            ON %I.beauty_contest (paket_tahap_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_beauty_contest_tenant
            ON %I.beauty_contest (tenant_id) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.tender_undangan IS
            'Partisipasi vendor pada paket (undangan terbatas atau apply). Modul: eproc-tender (Plan 10). Perluasan MVP.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.tender_undangan.tender_undangan_sumber IS
            'undangan = dikirim panitia; apply = vendor apply terbuka.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.aanwijzing IS
            'Meeting aanwijzing 1:1 dengan paket_tahap. Modul: eproc-tender.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.aanwijzing_presensi IS
            'Kehadiran vendor per meeting aanwijzing.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.aanwijzing_tanya_jawab IS
            'Q&A vendor–panitia pada aanwijzing; jawaban nullable sampai dijawab.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.beauty_contest IS
            'Jadwal/skor beauty contest per vendor per paket_tahap (pluggable).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.paket_detail.paket_kbli IS
            'Filter KBLI apply terbuka (eproc-tender); null/empty = tanpa filter. Samakan tipe dengan vendor_detail.vendor_kbli.' $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL tabel tender eProcurement diterapkan di schema %.', v_schema;
END $$;
