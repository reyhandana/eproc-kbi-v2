-- =============================================================================
-- 030 — DDL domain: tabel master data eProcurement (Plan 03 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: evaluasi_formula, bidding_tipe_ronde, tahap, evaluasi_metode,
--           evaluasi_metode_komponen, metode, jenis_pengadaan, metode_tahap,
--           kriteria_evaluasi, dokumen_metode, kbli
--
-- Seed: evaluasi_formula, bidding_tipe_ronde, tahap (FSD-4.2)
-- Tidak men-seed metode_tahap / metode / jenis / kbli / profil evaluasi
--
-- Prasyarat: schema + tabel fw_users dari snapshot framework
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint sebelum ADD / ON CONFLICT DO NOTHING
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

    -- Helper sesi: PK + FK audit ke fw_users (CREATE FUNCTION lewat EXECUTE — wajib di dalam DO plpgsql)
    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_md_pk_audit(p_schema text, p_table text, p_pk text)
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_md_add_fk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_md_add_chk(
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

    -- ── evaluasi_formula (katalog global) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.evaluasi_formula (
            evaluasi_formula_id             UUID NOT NULL DEFAULT gen_random_uuid(),
            evaluasi_formula_kode           VARCHAR(64) NOT NULL,
            evaluasi_formula_nama           VARCHAR(255) NOT NULL,
            evaluasi_formula_butuh_komponen BOOLEAN NOT NULL DEFAULT false,
            created_by                      VARCHAR(50) NULL,
            updated_by                      VARCHAR(50) NULL,
            approved_by                     VARCHAR(50) NULL,
            created_at                      TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                      TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── bidding_tipe_ronde (katalog global) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.bidding_tipe_ronde (
            bidding_tipe_ronde_id   UUID NOT NULL DEFAULT gen_random_uuid(),
            bidding_tipe_ronde_kode VARCHAR(64) NOT NULL,
            bidding_tipe_ronde_nama VARCHAR(255) NOT NULL,
            created_by              VARCHAR(50) NULL,
            updated_by              VARCHAR(50) NULL,
            approved_by             VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NULL DEFAULT now(),
            updated_at              TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── tahap (katalog global FSD-4.2) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.tahap (
            tahap_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tahap_kode     VARCHAR(64) NOT NULL,
            tahap_nama     VARCHAR(255) NOT NULL,
            tahap_kategori VARCHAR(32) NOT NULL,
            default_day    INTEGER NULL,
            created_by     VARCHAR(50) NULL,
            updated_by     VARCHAR(50) NULL,
            approved_by    VARCHAR(50) NULL,
            created_at     TIMESTAMPTZ NULL DEFAULT now(),
            updated_at     TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── evaluasi_metode (profil per tenant) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.evaluasi_metode (
            evaluasi_metode_id                         UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                                  UUID NOT NULL,
            evaluasi_formula_id                        UUID NOT NULL,
            evaluasi_metode_nama                       VARCHAR(255) NOT NULL,
            evaluasi_metode_min_skor_teknis            NUMERIC(6,2) NULL,
            evaluasi_metode_preferensi_tkdn_maksimal   NUMERIC(6,2) NULL,
            evaluasi_metode_status                     VARCHAR(50) NOT NULL DEFAULT 'draft',
            created_by                                 VARCHAR(50) NULL,
            updated_by                                 VARCHAR(50) NULL,
            approved_by                                VARCHAR(50) NULL,
            created_at                                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── evaluasi_metode_komponen ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.evaluasi_metode_komponen (
            evaluasi_metode_komponen_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                       UUID NOT NULL,
            evaluasi_metode_id              UUID NOT NULL,
            evaluasi_metode_komponen_nama   VARCHAR(255) NOT NULL,
            evaluasi_metode_komponen_tipe   VARCHAR(32) NOT NULL,
            evaluasi_metode_komponen_sumber VARCHAR(32) NOT NULL,
            evaluasi_metode_komponen_bobot  NUMERIC(6,2) NULL,
            evaluasi_metode_komponen_urutan INTEGER NOT NULL,
            created_by                      VARCHAR(50) NULL,
            updated_by                      VARCHAR(50) NULL,
            approved_by                     VARCHAR(50) NULL,
            created_at                      TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                      TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── metode ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.metode (
            metode_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id          UUID NOT NULL,
            metode_kode        VARCHAR(64) NOT NULL,
            metode_nama        VARCHAR(255) NOT NULL,
            metode_deskripsi   TEXT NULL,
            metode_urutan      INTEGER NOT NULL DEFAULT 0,
            evaluasi_metode_id UUID NULL,
            created_by         VARCHAR(50) NULL,
            updated_by         VARCHAR(50) NULL,
            approved_by        VARCHAR(50) NULL,
            created_at         TIMESTAMPTZ NULL DEFAULT now(),
            updated_at         TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── jenis_pengadaan ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.jenis_pengadaan (
            jenis_pengadaan_id   UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            jenis_pengadaan_nama VARCHAR(255) NOT NULL,
            evaluasi_metode_id   UUID NULL,
            created_by           VARCHAR(50) NULL,
            updated_by           VARCHAR(50) NULL,
            approved_by          VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NULL DEFAULT now(),
            updated_at           TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── metode_tahap ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.metode_tahap (
            metode_tahap_id            UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            metode_id                  UUID NOT NULL,
            tahap_id                   UUID NOT NULL,
            metode_tahap_urutan        INTEGER NOT NULL,
            metode_tahap_wajib         BOOLEAN NOT NULL DEFAULT true,
            metode_tahap_default       BOOLEAN NOT NULL DEFAULT true,
            metode_tahap_tampil_vendor BOOLEAN NOT NULL DEFAULT true,
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            approved_by                VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── kriteria_evaluasi ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.kriteria_evaluasi (
            kriteria_evaluasi_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            tahap_id             UUID NOT NULL,
            kriteria_nama        VARCHAR(255) NOT NULL,
            kriteria_bobot       NUMERIC(6,2) NULL,
            kriteria_kategori    VARCHAR(64) NULL,
            created_by           VARCHAR(50) NULL,
            updated_by           VARCHAR(50) NULL,
            approved_by          VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NULL DEFAULT now(),
            updated_at           TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── dokumen_metode ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.dokumen_metode (
            dokumen_metode_id    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            metode_id            UUID NOT NULL,
            dokumen_metode_nama  VARCHAR(255) NOT NULL,
            dokumen_metode_wajib BOOLEAN NOT NULL DEFAULT false,
            created_by           VARCHAR(50) NULL,
            updated_by           VARCHAR(50) NULL,
            approved_by          VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NULL DEFAULT now(),
            updated_at           TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── kbli ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.kbli (
            kbli_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id     UUID NOT NULL,
            kbli_tahun    INTEGER NOT NULL DEFAULT 2023,
            kbli_kode     VARCHAR(32) NOT NULL,
            kbli_nama     VARCHAR(512) NOT NULL,
            kbli_induk_id UUID NULL,
            created_by    VARCHAR(50) NULL,
            updated_by    VARCHAR(50) NULL,
            approved_by   VARCHAR(50) NULL,
            created_at    TIMESTAMPTZ NULL DEFAULT now(),
            updated_at    TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- PK + audit FK (urutan: induk dulu)
    PERFORM pg_temp.eproc_md_pk_audit(v_schema, 'evaluasi_formula', 'evaluasi_formula_id');
    PERFORM pg_temp.eproc_md_pk_audit(v_schema, 'bidding_tipe_ronde', 'bidding_tipe_ronde_id');
    PERFORM pg_temp.eproc_md_pk_audit(v_schema, 'tahap', 'tahap_id');
    PERFORM pg_temp.eproc_md_pk_audit(v_schema, 'evaluasi_metode', 'evaluasi_metode_id');
    PERFORM pg_temp.eproc_md_pk_audit(v_schema, 'evaluasi_metode_komponen', 'evaluasi_metode_komponen_id');
    PERFORM pg_temp.eproc_md_pk_audit(v_schema, 'metode', 'metode_id');
    PERFORM pg_temp.eproc_md_pk_audit(v_schema, 'jenis_pengadaan', 'jenis_pengadaan_id');
    PERFORM pg_temp.eproc_md_pk_audit(v_schema, 'metode_tahap', 'metode_tahap_id');
    PERFORM pg_temp.eproc_md_pk_audit(v_schema, 'kriteria_evaluasi', 'kriteria_evaluasi_id');
    PERFORM pg_temp.eproc_md_pk_audit(v_schema, 'dokumen_metode', 'dokumen_metode_id');
    PERFORM pg_temp.eproc_md_pk_audit(v_schema, 'kbli', 'kbli_id');

    -- FK domain
    PERFORM pg_temp.eproc_md_add_fk(v_schema, 'evaluasi_metode', 'fk_evaluasi_metode_formula',
        'evaluasi_formula_id', 'evaluasi_formula', 'evaluasi_formula_id', 'ON DELETE RESTRICT');
    PERFORM pg_temp.eproc_md_add_fk(v_schema, 'evaluasi_metode_komponen', 'fk_evaluasi_metode_komponen_parent',
        'evaluasi_metode_id', 'evaluasi_metode', 'evaluasi_metode_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_md_add_fk(v_schema, 'metode', 'fk_metode_evaluasi_metode',
        'evaluasi_metode_id', 'evaluasi_metode', 'evaluasi_metode_id', 'ON DELETE SET NULL');
    PERFORM pg_temp.eproc_md_add_fk(v_schema, 'jenis_pengadaan', 'fk_jenis_pengadaan_evaluasi_metode',
        'evaluasi_metode_id', 'evaluasi_metode', 'evaluasi_metode_id', 'ON DELETE SET NULL');
    PERFORM pg_temp.eproc_md_add_fk(v_schema, 'metode_tahap', 'fk_metode_tahap_metode',
        'metode_id', 'metode', 'metode_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_md_add_fk(v_schema, 'metode_tahap', 'fk_metode_tahap_tahap',
        'tahap_id', 'tahap', 'tahap_id', 'ON DELETE RESTRICT');
    PERFORM pg_temp.eproc_md_add_fk(v_schema, 'kriteria_evaluasi', 'fk_kriteria_evaluasi_tahap',
        'tahap_id', 'tahap', 'tahap_id', 'ON DELETE RESTRICT');
    PERFORM pg_temp.eproc_md_add_fk(v_schema, 'dokumen_metode', 'fk_dokumen_metode_metode',
        'metode_id', 'metode', 'metode_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_md_add_fk(v_schema, 'kbli', 'fk_kbli_induk',
        'kbli_induk_id', 'kbli', 'kbli_id', 'ON DELETE SET NULL');

    -- CHECK longgar (total bobot 100 = handler, bukan agregat SQL)
    PERFORM pg_temp.eproc_md_add_chk(v_schema, 'tahap', 'chk_tahap_kategori',
        $expr$tahap_kategori IN ('Inti', 'Pluggable', 'Konfigurabel')$expr$);
    PERFORM pg_temp.eproc_md_add_chk(v_schema, 'tahap', 'chk_tahap_default_day',
        $expr$default_day IS NULL OR default_day >= 0$expr$);
    PERFORM pg_temp.eproc_md_add_chk(v_schema, 'evaluasi_metode', 'chk_evaluasi_metode_status',
        $expr$evaluasi_metode_status IN ('draft', 'aktif', 'nonaktif')$expr$);
    PERFORM pg_temp.eproc_md_add_chk(v_schema, 'evaluasi_metode_komponen', 'chk_evaluasi_metode_komponen_tipe',
        $expr$evaluasi_metode_komponen_tipe IN ('pass_fail', 'skor')$expr$);
    PERFORM pg_temp.eproc_md_add_chk(v_schema, 'evaluasi_metode_komponen', 'chk_evaluasi_metode_komponen_sumber',
        $expr$evaluasi_metode_komponen_sumber IN ('manual', 'harga_otomatis')$expr$);
    PERFORM pg_temp.eproc_md_add_chk(v_schema, 'evaluasi_metode_komponen', 'chk_evaluasi_metode_komponen_bobot',
        $expr$evaluasi_metode_komponen_bobot IS NULL OR (evaluasi_metode_komponen_bobot >= 0 AND evaluasi_metode_komponen_bobot <= 100)$expr$);
    PERFORM pg_temp.eproc_md_add_chk(v_schema, 'evaluasi_metode_komponen', 'chk_evaluasi_metode_komponen_harga_otomatis',
        $expr$evaluasi_metode_komponen_sumber <> 'harga_otomatis' OR evaluasi_metode_komponen_tipe = 'skor'$expr$);
    PERFORM pg_temp.eproc_md_add_chk(v_schema, 'kriteria_evaluasi', 'chk_kriteria_evaluasi_bobot',
        $expr$kriteria_bobot IS NULL OR (kriteria_bobot >= 0 AND kriteria_bobot <= 100)$expr$);
    PERFORM pg_temp.eproc_md_add_chk(v_schema, 'kbli', 'chk_kbli_tahun',
        $expr$kbli_tahun BETWEEN 1990 AND 2100$expr$);

    -- Unique + index
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_evaluasi_formula_kode
            ON %I.evaluasi_formula (evaluasi_formula_kode) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_bidding_tipe_ronde_kode
            ON %I.bidding_tipe_ronde (bidding_tipe_ronde_kode) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_tahap_kode
            ON %I.tahap (tahap_kode) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_evaluasi_metode_tenant_nama
            ON %I.evaluasi_metode (tenant_id, evaluasi_metode_nama) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_evaluasi_metode_formula
            ON %I.evaluasi_metode (evaluasi_formula_id) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_evaluasi_metode_komponen_urutan
            ON %I.evaluasi_metode_komponen (evaluasi_metode_id, evaluasi_metode_komponen_urutan) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_evaluasi_metode_komponen_parent
            ON %I.evaluasi_metode_komponen (evaluasi_metode_id) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_metode_tenant_kode
            ON %I.metode (tenant_id, metode_kode) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_metode_tenant_urutan
            ON %I.metode (tenant_id, metode_urutan) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_jenis_pengadaan_tenant_nama
            ON %I.jenis_pengadaan (tenant_id, jenis_pengadaan_nama) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_metode_tahap_metode_tahap
            ON %I.metode_tahap (metode_id, tahap_id) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_metode_tahap_metode_urutan
            ON %I.metode_tahap (metode_id, metode_tahap_urutan) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_kriteria_evaluasi_tahap
            ON %I.kriteria_evaluasi (tenant_id, tahap_id) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_dokumen_metode_metode_nama
            ON %I.dokumen_metode (metode_id, dokumen_metode_nama) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_kbli_tenant_tahun_kode
            ON %I.kbli (tenant_id, kbli_tahun, kbli_kode) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_kbli_tenant_tahun
            ON %I.kbli (tenant_id, kbli_tahun) $sql$, v_schema);
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_kbli_induk
            ON %I.kbli (kbli_induk_id) $sql$, v_schema);

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.evaluasi_formula IS
            'Katalog algoritma pemenang (Plan 03); hitung di evaluasi' $sql$, v_schema);
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.evaluasi_metode_komponen IS
            'Total bobot skor=100 dan harga_otomatis tanpa skor manual: validasi handler (bukan CHECK agregat)' $sql$, v_schema);
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.tahap IS
            'Katalog tahap FSD-4.2; pemetaan per metode di metode_tahap (bukan seed hardcoded)' $sql$, v_schema);

    -- ── Seed evaluasi_formula ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.evaluasi_formula (
            evaluasi_formula_kode, evaluasi_formula_nama, evaluasi_formula_butuh_komponen
        )
        SELECT v.kode, v.nama, v.butuh
        FROM (
            VALUES
                ('lowest_price', 'Harga Terendah', false),
                ('weighted_scoring', 'Weighted Scoring', true),
                ('hea_tkdn', 'HEA-TKDN', false),
                ('mpv', 'MPV (Matriks Penilaian Vendor)', false),
                ('fppmkl', 'FPPMKL', false),
                ('ba_pemeriksa', 'Rekomendasi BA Pemeriksa', false),
                ('reverse_auction_lowest', 'Reverse Auction (Harga Terendah Lelang)', false)
        ) AS v(kode, nama, butuh)
        ON CONFLICT (evaluasi_formula_kode) DO NOTHING
        $sql$,
        v_schema
    );

    -- ── Seed bidding_tipe_ronde ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.bidding_tipe_ronde (
            bidding_tipe_ronde_kode, bidding_tipe_ronde_nama
        )
        SELECT v.kode, v.nama
        FROM (
            VALUES
                ('informasi', 'Informasi'),
                ('dokumen', 'Dokumen'),
                ('harga', 'Harga'),
                ('final', 'Final')
        ) AS v(kode, nama)
        ON CONFLICT (bidding_tipe_ronde_kode) DO NOTHING
        $sql$,
        v_schema
    );

    -- ── Seed tahap FSD-4.2 ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.tahap (tahap_kode, tahap_nama, tahap_kategori)
        SELECT v.kode, v.nama, v.kategori
        FROM (
            VALUES
                ('prakualifikasi', 'Prakualifikasi', 'Pluggable'),
                ('aanwijzing', 'Aanwijzing', 'Inti'),
                ('evaluasi_teknis', 'Evaluasi Teknis', 'Inti'),
                ('e_bidding', 'e-Bidding', 'Inti'),
                ('beauty_contest', 'Beauty Contest', 'Konfigurabel'),
                ('koreksi_aritmatik', 'Koreksi Aritmatik', 'Konfigurabel'),
                ('pascakualifikasi', 'Pascakualifikasi', 'Konfigurabel'),
                ('klarifikasi_negosiasi', 'Klarifikasi / Negosiasi', 'Inti'),
                ('reverse_auction', 'Reverse Auction (Lelang)', 'Pluggable'),
                ('mpv', 'MPV (Matriks Penilaian Vendor)', 'Pluggable'),
                ('fppmkl', 'FPPMKL', 'Pluggable'),
                ('penetapan_pemenang', 'Penetapan Pemenang', 'Inti'),
                ('masa_sanggah', 'Masa Sanggah', 'Konfigurabel'),
                ('assign_pic', 'Assign PIC', 'Pluggable'),
                ('po_spk', 'PO/SPK + Terms of Payment', 'Konfigurabel'),
                ('agreement', 'Agreement', 'Pluggable'),
                ('bast', 'BAST', 'Inti'),
                ('kick_off', 'Kick Off Meeting', 'Pluggable')
        ) AS v(kode, nama, kategori)
        ON CONFLICT (tahap_kode) DO NOTHING
        $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL master data eProcurement diterapkan di schema %.', v_schema;
END $$;
