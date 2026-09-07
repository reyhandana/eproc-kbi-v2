-- =============================================================================
-- 049 — DDL domain: tabel evaluasi eProcurement (Plan 12 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: evaluasi_skor, evaluasi_hasil, negosiasi, mpv, fppmkl, sanggah
--
-- BUKAN milik skrip ini: evaluasi_formula / evaluasi_metode /
--           evaluasi_metode_komponen (sudah di 030 — FK saja)
--
-- Catatan: mpv / fppmkl / sanggah = stub DDL Fase 2
--          negosiasi = MVP; evaluasi_skor / evaluasi_hasil = MVP hitung
--
-- Prasyarat: fw_users + paket (042) + vendor (034) + evaluasi_metode_komponen (030)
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

    IF to_regclass(format('%I.paket', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket tidak ditemukan. Jalankan skrip 042 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.vendor', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.vendor tidak ditemukan. Jalankan skrip 034 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.evaluasi_metode_komponen', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.evaluasi_metode_komponen tidak ditemukan. Jalankan skrip master-data (030) terlebih dahulu.', v_schema;
    END IF;

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_evaluasi_pk_audit(p_schema text, p_table text, p_pk text)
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_evaluasi_add_fk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_evaluasi_add_chk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_evaluasi_add_uq(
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

    -- ── evaluasi_skor ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.evaluasi_skor (
            evaluasi_skor_id                   UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                          UUID NOT NULL,
            paket_id                           UUID NOT NULL,
            vendor_id                          UUID NOT NULL,
            evaluasi_metode_komponen_id        UUID NOT NULL,
            evaluasi_skor_nilai                NUMERIC(10,4) NOT NULL,
            evaluasi_skor_evaluator_user_id    VARCHAR(50) NULL,
            created_by                         VARCHAR(50) NULL,
            updated_by                         VARCHAR(50) NULL,
            created_at                         TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                         TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── evaluasi_hasil (snapshot per hitung — overwrite on recompute OK) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.evaluasi_hasil (
            evaluasi_hasil_id              UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                      UUID NOT NULL,
            paket_id                       UUID NOT NULL,
            vendor_id                      UUID NOT NULL,
            evaluasi_hasil_nilai_akhir     NUMERIC(14,4) NULL,
            evaluasi_hasil_rank            INTEGER NULL,
            evaluasi_hasil_detail          JSONB NULL,
            evaluasi_hasil_dihitung_pada   TIMESTAMPTZ NULL,
            created_by                     VARCHAR(50) NULL,
            updated_by                     VARCHAR(50) NULL,
            created_at                     TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                     TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── negosiasi (MVP) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.negosiasi (
            negosiasi_id                   UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                      UUID NOT NULL,
            paket_id                       UUID NOT NULL,
            vendor_id                      UUID NOT NULL,
            negosiasi_ronde                INTEGER NOT NULL DEFAULT 1,
            negosiasi_penawaran            NUMERIC(18,2) NULL,
            negosiasi_tawar_balik          NUMERIC(18,2) NULL,
            negosiasi_harga_akhir          NUMERIC(18,2) NULL,
            negosiasi_ba_url               TEXT NULL,
            negosiasi_status_approval      VARCHAR(32) NOT NULL DEFAULT 'draft',
            created_by                     VARCHAR(50) NULL,
            updated_by                     VARCHAR(50) NULL,
            approved_by                    VARCHAR(50) NULL,
            created_at                     TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                     TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── mpv (Fase 2) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.mpv (
            mpv_id           UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id        UUID NOT NULL,
            paket_id         UUID NOT NULL,
            vendor_id        UUID NOT NULL,
            mpv_matriks      JSONB NULL,
            mpv_skor_total   NUMERIC(14,4) NULL,
            mpv_status       VARCHAR(32) NOT NULL DEFAULT 'draft',
            created_by       VARCHAR(50) NULL,
            updated_by       VARCHAR(50) NULL,
            created_at       TIMESTAMPTZ NULL DEFAULT now(),
            updated_at       TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── fppmkl (Fase 2) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.fppmkl (
            fppmkl_id            UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            paket_id             UUID NOT NULL,
            vendor_id            UUID NOT NULL,
            fppmkl_kuesioner     JSONB NULL,
            fppmkl_skor_total    NUMERIC(14,4) NULL,
            fppmkl_status        VARCHAR(32) NOT NULL DEFAULT 'draft',
            created_by           VARCHAR(50) NULL,
            updated_by           VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NULL DEFAULT now(),
            updated_at           TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── sanggah (Fase 2) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.sanggah (
            sanggah_id               UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                UUID NOT NULL,
            paket_id                 UUID NOT NULL,
            vendor_id                UUID NOT NULL,
            sanggah_alasan           TEXT NOT NULL,
            sanggah_status           VARCHAR(32) NOT NULL DEFAULT 'diajukan',
            sanggah_tindak_lanjut    TEXT NULL,
            created_by               VARCHAR(50) NULL,
            updated_by               VARCHAR(50) NULL,
            approved_by              VARCHAR(50) NULL,
            created_at               TIMESTAMPTZ NULL DEFAULT now(),
            updated_at               TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    PERFORM pg_temp.eproc_evaluasi_pk_audit(v_schema, 'evaluasi_skor', 'evaluasi_skor_id');
    PERFORM pg_temp.eproc_evaluasi_pk_audit(v_schema, 'evaluasi_hasil', 'evaluasi_hasil_id');
    PERFORM pg_temp.eproc_evaluasi_pk_audit(v_schema, 'negosiasi', 'negosiasi_id');
    PERFORM pg_temp.eproc_evaluasi_pk_audit(v_schema, 'mpv', 'mpv_id');
    PERFORM pg_temp.eproc_evaluasi_pk_audit(v_schema, 'fppmkl', 'fppmkl_id');
    PERFORM pg_temp.eproc_evaluasi_pk_audit(v_schema, 'sanggah', 'sanggah_id');

    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'evaluasi_skor', 'fk_evaluasi_skor_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'evaluasi_skor', 'fk_evaluasi_skor_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');
    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'evaluasi_skor', 'fk_evaluasi_skor_komponen',
        'evaluasi_metode_komponen_id', 'evaluasi_metode_komponen', 'evaluasi_metode_komponen_id', 'ON DELETE RESTRICT');
    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'evaluasi_skor', 'fk_evaluasi_skor_evaluator',
        'evaluasi_skor_evaluator_user_id', 'fw_users', 'user_id', 'ON DELETE SET NULL');

    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'evaluasi_hasil', 'fk_evaluasi_hasil_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'evaluasi_hasil', 'fk_evaluasi_hasil_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'negosiasi', 'fk_negosiasi_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'negosiasi', 'fk_negosiasi_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'mpv', 'fk_mpv_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'mpv', 'fk_mpv_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'fppmkl', 'fk_fppmkl_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'fppmkl', 'fk_fppmkl_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'sanggah', 'fk_sanggah_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_evaluasi_add_fk(v_schema, 'sanggah', 'fk_sanggah_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_evaluasi_add_chk(v_schema, 'evaluasi_skor', 'chk_evaluasi_skor_nilai',
        $expr$evaluasi_skor_nilai >= 0$expr$);

    PERFORM pg_temp.eproc_evaluasi_add_chk(v_schema, 'evaluasi_hasil', 'chk_evaluasi_hasil_rank',
        $expr$evaluasi_hasil_rank IS NULL OR evaluasi_hasil_rank >= 1$expr$);

    PERFORM pg_temp.eproc_evaluasi_add_chk(v_schema, 'negosiasi', 'chk_negosiasi_ronde',
        $expr$negosiasi_ronde >= 1$expr$);
    PERFORM pg_temp.eproc_evaluasi_add_chk(v_schema, 'negosiasi', 'chk_negosiasi_status_approval',
        $expr$negosiasi_status_approval IN ('draft', 'pending_ba', 'approved', 'rejected')$expr$);
    PERFORM pg_temp.eproc_evaluasi_add_chk(v_schema, 'negosiasi', 'chk_negosiasi_penawaran',
        $expr$negosiasi_penawaran IS NULL OR negosiasi_penawaran >= 0$expr$);
    PERFORM pg_temp.eproc_evaluasi_add_chk(v_schema, 'negosiasi', 'chk_negosiasi_tawar_balik',
        $expr$negosiasi_tawar_balik IS NULL OR negosiasi_tawar_balik >= 0$expr$);
    PERFORM pg_temp.eproc_evaluasi_add_chk(v_schema, 'negosiasi', 'chk_negosiasi_harga_akhir',
        $expr$negosiasi_harga_akhir IS NULL OR negosiasi_harga_akhir >= 0$expr$);

    PERFORM pg_temp.eproc_evaluasi_add_chk(v_schema, 'mpv', 'chk_mpv_status',
        $expr$mpv_status IN ('draft', 'submitted', 'final')$expr$);

    PERFORM pg_temp.eproc_evaluasi_add_chk(v_schema, 'fppmkl', 'chk_fppmkl_status',
        $expr$fppmkl_status IN ('draft', 'submitted', 'final')$expr$);

    PERFORM pg_temp.eproc_evaluasi_add_chk(v_schema, 'sanggah', 'chk_sanggah_status',
        $expr$sanggah_status IN ('diajukan', 'diproses', 'ditolak', 'diterima')$expr$);

    PERFORM pg_temp.eproc_evaluasi_add_uq(v_schema, 'evaluasi_skor', 'uq_evaluasi_skor_paket_vendor_komponen',
        'paket_id, vendor_id, evaluasi_metode_komponen_id');
    PERFORM pg_temp.eproc_evaluasi_add_uq(v_schema, 'evaluasi_hasil', 'uq_evaluasi_hasil_paket_vendor',
        'paket_id, vendor_id');
    PERFORM pg_temp.eproc_evaluasi_add_uq(v_schema, 'negosiasi', 'uq_negosiasi_paket_vendor_ronde',
        'paket_id, vendor_id, negosiasi_ronde');
    PERFORM pg_temp.eproc_evaluasi_add_uq(v_schema, 'mpv', 'uq_mpv_paket_vendor',
        'paket_id, vendor_id');
    PERFORM pg_temp.eproc_evaluasi_add_uq(v_schema, 'fppmkl', 'uq_fppmkl_paket_vendor',
        'paket_id, vendor_id');

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_evaluasi_skor_paket
            ON %I.evaluasi_skor (paket_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_evaluasi_skor_tenant
            ON %I.evaluasi_skor (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_evaluasi_skor_vendor
            ON %I.evaluasi_skor (vendor_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_evaluasi_hasil_paket
            ON %I.evaluasi_hasil (paket_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_evaluasi_hasil_tenant
            ON %I.evaluasi_hasil (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_evaluasi_hasil_rank
            ON %I.evaluasi_hasil (paket_id, evaluasi_hasil_rank) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_negosiasi_paket
            ON %I.negosiasi (paket_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_negosiasi_tenant
            ON %I.negosiasi (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_mpv_paket
            ON %I.mpv (paket_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_fppmkl_paket
            ON %I.fppmkl (paket_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_sanggah_paket
            ON %I.sanggah (paket_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_sanggah_status
            ON %I.sanggah (sanggah_status) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.evaluasi_skor IS
            'Skor manual per komponen metode. Tolak entri untuk sumber harga_otomatis (handler). Modul: eproc-evaluasi (Plan 12).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.evaluasi_hasil IS
            'Snapshot hasil hitung per paket+vendor (nilai_akhir, rank, detail JSONB). Overwrite on recompute.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.evaluasi_hasil.evaluasi_hasil_detail IS
            'JSONB rincian perhitungan per komponen untuk audit.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.negosiasi IS
            'Negosiasi harga + BA (MVP). Status approval: draft|pending_ba|approved|rejected.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.mpv IS
            'Matriks MPV per paket+vendor. DDL Fase 2 — runtime stub di Task 2.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.fppmkl IS
            'Kuesioner FPPMKL. DDL Fase 2.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.sanggah IS
            'Sanggahan vendor. DDL Fase 2.' $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL tabel evaluasi eProcurement diterapkan di schema %.', v_schema;
END $$;
