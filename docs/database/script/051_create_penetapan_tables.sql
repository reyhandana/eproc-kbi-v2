-- =============================================================================
-- 051 — DDL domain: tabel penetapan eProcurement (Plan 13 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: penetapan, pic
--
-- Catatan MVP:
--   • penetapan: UNIQUE paket_id (satu penetapan per paket; history ditunda)
--   • pic: UNIQUE (paket_id, user_id); satu PIC aktif per paket ditegakkan handler Task 2
--   • penetapan_dasar_ranking: JSONB ringkas salinan ranking dari evaluasi_hasil
--
-- Prasyarat: fw_users + paket (042) + vendor (034) + evaluasi_hasil (049, baca runtime)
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

    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.eproc_penetapan_pk_audit(p_schema text, p_table text, p_pk text)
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_penetapan_add_fk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_penetapan_add_chk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_penetapan_add_uq(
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

    -- ── penetapan ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.penetapan (
            penetapan_id               UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            paket_id                   UUID NOT NULL,
            vendor_id_pemenang         UUID NOT NULL,
            penetapan_dasar_ranking    JSONB NULL,
            penetapan_status           VARCHAR(32) NOT NULL DEFAULT 'draft',
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            approved_by                VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── pic ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.pic (
            pic_id         UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id      UUID NOT NULL,
            paket_id       UUID NOT NULL,
            user_id        VARCHAR(50) NOT NULL,
            pic_status     VARCHAR(16) NOT NULL DEFAULT 'aktif',
            created_by     VARCHAR(50) NULL,
            updated_by     VARCHAR(50) NULL,
            created_at     TIMESTAMPTZ NULL DEFAULT now(),
            updated_at     TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    PERFORM pg_temp.eproc_penetapan_pk_audit(v_schema, 'penetapan', 'penetapan_id');
    PERFORM pg_temp.eproc_penetapan_pk_audit(v_schema, 'pic', 'pic_id');

    PERFORM pg_temp.eproc_penetapan_add_fk(v_schema, 'penetapan', 'fk_penetapan_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_penetapan_add_fk(v_schema, 'penetapan', 'fk_penetapan_vendor_pemenang',
        'vendor_id_pemenang', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_penetapan_add_fk(v_schema, 'pic', 'fk_pic_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_penetapan_add_fk(v_schema, 'pic', 'fk_pic_user',
        'user_id', 'fw_users', 'user_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_penetapan_add_chk(v_schema, 'penetapan', 'chk_penetapan_status',
        $expr$penetapan_status IN ('draft', 'direkomendasikan', 'pending_approval', 'ditetapkan', 'dibatalkan')$expr$);

    PERFORM pg_temp.eproc_penetapan_add_chk(v_schema, 'pic', 'chk_pic_status',
        $expr$pic_status IN ('aktif', 'nonaktif')$expr$);

    -- MVP: satu penetapan per paket (history multi-baris ditunda)
    PERFORM pg_temp.eproc_penetapan_add_uq(v_schema, 'penetapan', 'uq_penetapan_paket',
        'paket_id');
    PERFORM pg_temp.eproc_penetapan_add_uq(v_schema, 'pic', 'uq_pic_paket_user',
        'paket_id, user_id');

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_penetapan_tenant
            ON %I.penetapan (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_penetapan_status
            ON %I.penetapan (penetapan_status) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_penetapan_vendor
            ON %I.penetapan (vendor_id_pemenang) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_pic_paket
            ON %I.pic (paket_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_pic_tenant
            ON %I.pic (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_pic_status
            ON %I.pic (paket_id, pic_status) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.penetapan IS
            'Penetapan pemenang per paket (MVP UNIQUE paket_id). Status: draft|direkomendasikan|pending_approval|ditetapkan|dibatalkan. Modul: eproc-penetapan (Plan 13).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.penetapan.penetapan_dasar_ranking IS
            'JSONB ringkas salinan ranking dari evaluasi_hasil (audit dasar penetapan).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.pic IS
            'Assign PIC pelaksana paket. UNIQUE (paket_id, user_id); satu aktif per paket ditegakkan handler.' $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL tabel penetapan eProcurement diterapkan di schema %.', v_schema;
END $$;
