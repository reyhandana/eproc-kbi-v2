-- =============================================================================
-- 042 — DDL domain: tabel paket eProcurement (Plan 09 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: paket, paket_detail, paket_tahap, paket_dokumen
--
-- Catatan: tanpa vendor_id di paket (penetapan Plan 13)
--          tanpa tabel aanwijzing / bidding_* (milik modul tetangga)
--
-- Prasyarat: fw_users + usulan (040) + metode/tahap/metode_tahap/evaluasi_metode (030)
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

    IF to_regclass(format('%I.usulan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.usulan tidak ditemukan. Jalankan skrip 040 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.metode', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.metode tidak ditemukan. Jalankan skrip master-data (030) terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.tahap', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.tahap tidak ditemukan. Jalankan skrip master-data (030) terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.evaluasi_metode', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.evaluasi_metode tidak ditemukan. Jalankan skrip master-data (030) terlebih dahulu.', v_schema;
    END IF;

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_paket_pk_audit(p_schema text, p_table text, p_pk text)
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_paket_add_fk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_paket_add_chk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_paket_add_uq(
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

    -- ── paket ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.paket (
            paket_id            UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id           UUID NOT NULL,
            usulan_id           UUID NOT NULL,
            metode_id           UUID NOT NULL,
            evaluasi_metode_id  UUID NULL,
            paket_pic_user_id   VARCHAR(50) NULL,
            paket_judul         VARCHAR(255) NOT NULL,
            paket_hps           NUMERIC(18,2) NULL,
            paket_tkdn          NUMERIC(6,2) NULL,
            paket_status        VARCHAR(32) NOT NULL DEFAULT 'draft',
            created_by          VARCHAR(50) NULL,
            updated_by          VARCHAR(50) NULL,
            approved_by         VARCHAR(50) NULL,
            created_at          TIMESTAMPTZ NULL DEFAULT now(),
            updated_at          TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── paket_detail (1:1) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.paket_detail (
            paket_id              UUID NOT NULL,
            tenant_id             UUID NOT NULL,
            paket_tanggal_mulai   TIMESTAMPTZ NULL,
            paket_tanggal_publish TIMESTAMPTZ NULL,
            paket_tanggal_selesai TIMESTAMPTZ NULL,
            created_by            VARCHAR(50) NULL,
            updated_by            VARCHAR(50) NULL,
            approved_by           VARCHAR(50) NULL,
            created_at            TIMESTAMPTZ NULL DEFAULT now(),
            updated_at            TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── paket_tahap ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.paket_tahap (
            paket_tahap_id            UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                 UUID NOT NULL,
            paket_id                  UUID NOT NULL,
            tahap_id                  UUID NOT NULL,
            paket_tahap_urutan        INTEGER NOT NULL,
            paket_tahap_status        VARCHAR(32) NOT NULL DEFAULT 'pending',
            paket_tahap_dibuka_pada   TIMESTAMPTZ NULL,
            paket_tahap_ditutup_pada  TIMESTAMPTZ NULL,
            created_by                VARCHAR(50) NULL,
            updated_by                VARCHAR(50) NULL,
            approved_by               VARCHAR(50) NULL,
            created_at                TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── paket_dokumen ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.paket_dokumen (
            paket_dokumen_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id              UUID NOT NULL,
            paket_id               UUID NOT NULL,
            paket_dokumen_jenis    VARCHAR(64) NOT NULL,
            paket_dokumen_versi    INTEGER NOT NULL DEFAULT 1,
            paket_dokumen_url      TEXT NOT NULL,
            paket_dokumen_nama     VARCHAR(255) NULL,
            paket_dokumen_rahasia  BOOLEAN NOT NULL DEFAULT false,
            created_by             VARCHAR(50) NULL,
            updated_by             VARCHAR(50) NULL,
            approved_by            VARCHAR(50) NULL,
            created_at             TIMESTAMPTZ NULL DEFAULT now(),
            updated_at             TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    PERFORM pg_temp.eproc_paket_pk_audit(v_schema, 'paket', 'paket_id');
    PERFORM pg_temp.eproc_paket_pk_audit(v_schema, 'paket_detail', 'paket_id');
    PERFORM pg_temp.eproc_paket_pk_audit(v_schema, 'paket_tahap', 'paket_tahap_id');
    PERFORM pg_temp.eproc_paket_pk_audit(v_schema, 'paket_dokumen', 'paket_dokumen_id');

    PERFORM pg_temp.eproc_paket_add_fk(v_schema, 'paket', 'fk_paket_usulan',
        'usulan_id', 'usulan', 'usulan_id', 'ON DELETE RESTRICT');
    PERFORM pg_temp.eproc_paket_add_fk(v_schema, 'paket', 'fk_paket_metode',
        'metode_id', 'metode', 'metode_id', 'ON DELETE RESTRICT');
    PERFORM pg_temp.eproc_paket_add_fk(v_schema, 'paket', 'fk_paket_evaluasi_metode',
        'evaluasi_metode_id', 'evaluasi_metode', 'evaluasi_metode_id', 'ON DELETE SET NULL');
    PERFORM pg_temp.eproc_paket_add_fk(v_schema, 'paket', 'fk_paket_pic_user',
        'paket_pic_user_id', 'fw_users', 'user_id', 'ON DELETE SET NULL');

    PERFORM pg_temp.eproc_paket_add_fk(v_schema, 'paket_detail', 'fk_paket_detail_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_paket_add_fk(v_schema, 'paket_tahap', 'fk_paket_tahap_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_paket_add_fk(v_schema, 'paket_tahap', 'fk_paket_tahap_tahap',
        'tahap_id', 'tahap', 'tahap_id', 'ON DELETE RESTRICT');
    PERFORM pg_temp.eproc_paket_add_fk(v_schema, 'paket_dokumen', 'fk_paket_dokumen_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');

    PERFORM pg_temp.eproc_paket_add_chk(v_schema, 'paket', 'chk_paket_status',
        $expr$paket_status IN ('draft', 'published', 'berjalan', 'evaluasi', 'selesai', 'dibatalkan', 'tender_ulang')$expr$);
    PERFORM pg_temp.eproc_paket_add_chk(v_schema, 'paket', 'chk_paket_hps',
        $expr$paket_hps IS NULL OR paket_hps >= 0$expr$);
    PERFORM pg_temp.eproc_paket_add_chk(v_schema, 'paket', 'chk_paket_tkdn',
        $expr$paket_tkdn IS NULL OR (paket_tkdn >= 0 AND paket_tkdn <= 100)$expr$);

    PERFORM pg_temp.eproc_paket_add_chk(v_schema, 'paket_tahap', 'chk_paket_tahap_status',
        $expr$paket_tahap_status IN ('pending', 'ongoing', 'closed', 'skipped')$expr$);
    PERFORM pg_temp.eproc_paket_add_chk(v_schema, 'paket_tahap', 'chk_paket_tahap_urutan',
        $expr$paket_tahap_urutan > 0$expr$);

    PERFORM pg_temp.eproc_paket_add_chk(v_schema, 'paket_dokumen', 'chk_paket_dokumen_jenis',
        $expr$paket_dokumen_jenis IN ('tor_kak', 'hps', 'undangan', 'berita_acara', 'hasil_evaluasi', 'dokumen_penetapan')$expr$);
    PERFORM pg_temp.eproc_paket_add_chk(v_schema, 'paket_dokumen', 'chk_paket_dokumen_versi',
        $expr$paket_dokumen_versi >= 1$expr$);
    -- HPS wajib rahasia
    PERFORM pg_temp.eproc_paket_add_chk(v_schema, 'paket_dokumen', 'chk_paket_dokumen_hps_rahasia',
        $expr$paket_dokumen_jenis <> 'hps' OR paket_dokumen_rahasia = true$expr$);

    PERFORM pg_temp.eproc_paket_add_uq(v_schema, 'paket_tahap', 'uq_paket_tahap_paket_tahap',
        'paket_id, tahap_id');
    PERFORM pg_temp.eproc_paket_add_uq(v_schema, 'paket_tahap', 'uq_paket_tahap_paket_urutan',
        'paket_id, paket_tahap_urutan');

    -- Satu usulan → paling banyak satu paket (1 approved = 1 paket)
    PERFORM pg_temp.eproc_paket_add_uq(v_schema, 'paket', 'uq_paket_usulan',
        'usulan_id');

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_paket_tenant_status
            ON %I.paket (tenant_id, paket_status) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_paket_metode
            ON %I.paket (metode_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_paket_evaluasi_metode
            ON %I.paket (evaluasi_metode_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_paket_detail_tenant
            ON %I.paket_detail (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_paket_tahap_paket
            ON %I.paket_tahap (paket_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_paket_tahap_tenant_status
            ON %I.paket_tahap (tenant_id, paket_tahap_status) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_paket_dokumen_paket
            ON %I.paket_dokumen (paket_id) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.paket IS
            'Header paket pengadaan dari usulan disetujui. Modul: eproc-paket (Plan 09). SSOT orkestrasi tahap.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.paket.evaluasi_metode_id IS
            'Profil evaluasi: resolusi metode → jenis_pengadaan → wajib pilih manual; override Tim Pengadaan sebelum evaluasi.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.paket.paket_pic_user_id IS
            'PIC awal nullable → fw_users.user_id.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.paket_detail IS
            'Detail 1:1 paket — tanggal mulai, publish, selesai.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.paket_tahap IS
            'Instance tahap per paket (materialisasi dari metode_tahap). SSOT status tahap.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.paket_dokumen IS
            'Dokumen paket; jenis hps wajib paket_dokumen_rahasia=true.' $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL tabel paket eProcurement diterapkan di schema %.', v_schema;
END $$;
