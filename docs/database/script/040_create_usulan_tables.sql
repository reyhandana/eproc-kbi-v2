-- =============================================================================
-- 040 — DDL domain: tabel usulan eProcurement (Plan 08 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: usulan, usulan_detail, usulan_dokumen, usulan_tim, usulan_vendor
--
-- Catatan: unit_id VARCHAR(50) nullable TANPA FK (master unit belum ada)
--          prinsip_id / anggaran_id UUID nullable TANPA FK (Plan 07 dilewati)
--          metode_id → metode ON DELETE RESTRICT
--          rencana_item_id → rencana_item ON DELETE SET NULL
--          vendor_id → vendor ON DELETE RESTRICT
--
-- Prasyarat: fw_users + metode (030) + rencana_item (036) + vendor (034)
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

    IF to_regclass(format('%I.metode', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.metode tidak ditemukan. Jalankan skrip master-data (030) terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.rencana_item', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.rencana_item tidak ditemukan. Jalankan skrip 036 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.vendor', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.vendor tidak ditemukan. Jalankan skrip 034 terlebih dahulu.', v_schema;
    END IF;

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_usulan_pk_audit(p_schema text, p_table text, p_pk text)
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_usulan_add_fk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_usulan_add_chk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_usulan_add_uq(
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

    -- ── usulan ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.usulan (
            usulan_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id          UUID NOT NULL,
            unit_id            VARCHAR(50) NULL,
            metode_id          UUID NOT NULL,
            rencana_item_id    UUID NULL,
            prinsip_id         UUID NULL,
            anggaran_id        UUID NULL,
            usulan_judul       VARCHAR(255) NOT NULL,
            usulan_deskripsi   TEXT NULL,
            usulan_hps         NUMERIC(18,2) NULL,
            usulan_status      VARCHAR(32) NOT NULL DEFAULT 'draft',
            usulan_saldo_reserved BOOLEAN NOT NULL DEFAULT false,
            created_by         VARCHAR(50) NULL,
            updated_by         VARCHAR(50) NULL,
            approved_by        VARCHAR(50) NULL,
            created_at         TIMESTAMPTZ NULL DEFAULT now(),
            updated_at         TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── usulan_detail (1:1) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.usulan_detail (
            usulan_id                       UUID NOT NULL,
            tenant_id                       UUID NOT NULL,
            usulan_ruang_lingkup            TEXT NULL,
            usulan_justifikasi              TEXT NULL,
            usulan_penunjukan_ke            VARCHAR(255) NULL,
            usulan_potensi_kenaikan_harga   TEXT NULL,
            created_by                      VARCHAR(50) NULL,
            updated_by                      VARCHAR(50) NULL,
            approved_by                     VARCHAR(50) NULL,
            created_at                      TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                      TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── usulan_dokumen ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.usulan_dokumen (
            usulan_dokumen_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id             UUID NOT NULL,
            usulan_id             UUID NOT NULL,
            usulan_dokumen_jenis  VARCHAR(64) NOT NULL,
            usulan_dokumen_url    TEXT NOT NULL,
            usulan_dokumen_nama   VARCHAR(255) NULL,
            created_by            VARCHAR(50) NULL,
            updated_by            VARCHAR(50) NULL,
            approved_by           VARCHAR(50) NULL,
            created_at            TIMESTAMPTZ NULL DEFAULT now(),
            updated_at            TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── usulan_tim ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.usulan_tim (
            usulan_tim_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id           UUID NOT NULL,
            usulan_id           UUID NOT NULL,
            user_id             VARCHAR(50) NOT NULL,
            usulan_tim_peran    VARCHAR(64) NOT NULL,
            usulan_tim_otomatis BOOLEAN NOT NULL DEFAULT false,
            created_by          VARCHAR(50) NULL,
            updated_by          VARCHAR(50) NULL,
            approved_by         VARCHAR(50) NULL,
            created_at          TIMESTAMPTZ NULL DEFAULT now(),
            updated_at          TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── usulan_vendor ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.usulan_vendor (
            usulan_vendor_id              UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                     UUID NOT NULL,
            usulan_id                     UUID NOT NULL,
            vendor_id                     UUID NOT NULL,
            usulan_vendor_diundang_pada   TIMESTAMPTZ NULL DEFAULT now(),
            created_by                    VARCHAR(50) NULL,
            updated_by                    VARCHAR(50) NULL,
            approved_by                   VARCHAR(50) NULL,
            created_at                    TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                    TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- Kolom flag reservasi pagu (idempotent bila tabel sudah ada dari versi lama)
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'usulan'
          AND column_name = 'usulan_saldo_reserved'
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.usulan ADD COLUMN usulan_saldo_reserved BOOLEAN NOT NULL DEFAULT false',
            v_schema
        );
    END IF;

    PERFORM pg_temp.eproc_usulan_pk_audit(v_schema, 'usulan', 'usulan_id');
    PERFORM pg_temp.eproc_usulan_pk_audit(v_schema, 'usulan_detail', 'usulan_id');
    PERFORM pg_temp.eproc_usulan_pk_audit(v_schema, 'usulan_dokumen', 'usulan_dokumen_id');
    PERFORM pg_temp.eproc_usulan_pk_audit(v_schema, 'usulan_tim', 'usulan_tim_id');
    PERFORM pg_temp.eproc_usulan_pk_audit(v_schema, 'usulan_vendor', 'usulan_vendor_id');

    PERFORM pg_temp.eproc_usulan_add_fk(v_schema, 'usulan', 'fk_usulan_metode',
        'metode_id', 'metode', 'metode_id', 'ON DELETE RESTRICT');
    PERFORM pg_temp.eproc_usulan_add_fk(v_schema, 'usulan', 'fk_usulan_rencana_item',
        'rencana_item_id', 'rencana_item', 'rencana_item_id', 'ON DELETE SET NULL');

    PERFORM pg_temp.eproc_usulan_add_fk(v_schema, 'usulan_detail', 'fk_usulan_detail_usulan',
        'usulan_id', 'usulan', 'usulan_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_usulan_add_fk(v_schema, 'usulan_dokumen', 'fk_usulan_dokumen_usulan',
        'usulan_id', 'usulan', 'usulan_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_usulan_add_fk(v_schema, 'usulan_tim', 'fk_usulan_tim_usulan',
        'usulan_id', 'usulan', 'usulan_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_usulan_add_fk(v_schema, 'usulan_tim', 'fk_usulan_tim_user',
        'user_id', 'fw_users', 'user_id', 'ON DELETE RESTRICT');
    PERFORM pg_temp.eproc_usulan_add_fk(v_schema, 'usulan_vendor', 'fk_usulan_vendor_usulan',
        'usulan_id', 'usulan', 'usulan_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_usulan_add_fk(v_schema, 'usulan_vendor', 'fk_usulan_vendor_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_usulan_add_chk(v_schema, 'usulan', 'chk_usulan_status',
        $expr$usulan_status IN ('draft', 'dikirim', 'pending', 'disetujui', 'ditolak', 'dikembalikan')$expr$);
    PERFORM pg_temp.eproc_usulan_add_chk(v_schema, 'usulan', 'chk_usulan_hps',
        $expr$usulan_hps IS NULL OR usulan_hps >= 0$expr$);

    PERFORM pg_temp.eproc_usulan_add_uq(v_schema, 'usulan_tim', 'uq_usulan_tim_usulan_user',
        'usulan_id, user_id');
    PERFORM pg_temp.eproc_usulan_add_uq(v_schema, 'usulan_vendor', 'uq_usulan_vendor_usulan_vendor',
        'usulan_id, vendor_id');

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_usulan_tenant_status
            ON %I.usulan (tenant_id, usulan_status) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_usulan_tenant_unit
            ON %I.usulan (tenant_id, unit_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_usulan_metode
            ON %I.usulan (metode_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_usulan_rencana_item
            ON %I.usulan (rencana_item_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_usulan_detail_tenant
            ON %I.usulan_detail (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_usulan_dokumen_usulan
            ON %I.usulan_dokumen (usulan_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_usulan_tim_usulan
            ON %I.usulan_tim (usulan_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_usulan_vendor_usulan
            ON %I.usulan_vendor (usulan_id) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.usulan IS
            'Header permintaan/usulan pengadaan. Modul: eproc-usulan. 1 approved = 1 paket (Plan 09).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.usulan.unit_id IS
            'Kode unit nullable tanpa FK — master unit belum ada.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.usulan.prinsip_id IS
            'UUID opsional tanpa FK — tabel prinsip Plan 07 belum ada.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.usulan.anggaran_id IS
            'UUID opsional tanpa FK — tabel anggaran Plan 07 belum ada.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.usulan.usulan_saldo_reserved IS
            'true bila HPS sudah direserve dari rencana_item_saldo (submit); dilepas saat ditolak/dikembalikan; di-clear saat disetujui (commit).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.usulan_detail IS
            'Detail 1:1 usulan (ruang lingkup, justifikasi penunjukan).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.usulan_tim IS
            'Anggota tim pengadaan per usulan; usulan_tim_otomatis=true bila dari ambang HPS.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.usulan_vendor IS
            'Vendor diundang pada usulan (metode terbatas).' $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL tabel usulan eProcurement diterapkan di schema %.', v_schema;
END $$;
