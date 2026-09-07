-- =============================================================================
-- 053 — DDL domain: tabel kontrak eProcurement (Plan 14 Task 1)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Produces: kontrak, kontrak_versi, kontrak_legal, po_spk, agreement, bast, kick_off
--
-- Catatan MVP:
--   • kontrak: UNIQUE paket_id (satu kontrak per paket)
--   • kontrak_versi: UNIQUE (kontrak_id, kontrak_versi_nomor)
--   • po_spk / agreement: UNIQUE kontrak_id (1:1)
--   • kontrak_legal, kick_off: DDL Fase 2 (action stub di 054)
--   • po_spk_termin: JSONB Term of Payment (ToP)
--
-- Prasyarat: fw_users + paket (042) + vendor (034); penetapan (051) dibaca runtime
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint
-- Eksekusi manual user — jangan dijalankan oleh agent tanpa konfirmasi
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_kontrak_pk_audit(p_schema text, p_table text, p_pk text)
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_kontrak_add_fk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_kontrak_add_chk(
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
    CREATE OR REPLACE FUNCTION pg_temp.eproc_kontrak_add_uq(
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

    -- ── kontrak ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.kontrak (
            kontrak_id                 UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            paket_id                   UUID NOT NULL,
            vendor_id                  UUID NOT NULL,
            kontrak_pola_penutupan     VARCHAR(32) NOT NULL DEFAULT 'po_spk_agreement_bast',
            kontrak_nomor              VARCHAR(100) NULL,
            kontrak_nilai              NUMERIC(18, 2) NULL,
            kontrak_mulai              DATE NULL,
            kontrak_selesai            DATE NULL,
            kontrak_status             VARCHAR(32) NOT NULL DEFAULT 'draft',
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            approved_by                VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── kontrak_versi ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.kontrak_versi (
            kontrak_versi_id           UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            kontrak_id                 UUID NOT NULL,
            kontrak_versi_nomor        INTEGER NOT NULL,
            kontrak_versi_tipe         VARCHAR(16) NOT NULL DEFAULT 'draft',
            kontrak_versi_url          TEXT NULL,
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── kontrak_legal (Fase 2 DDL) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.kontrak_legal (
            kontrak_legal_id           UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            kontrak_id                 UUID NOT NULL,
            kontrak_legal_tanggal      DATE NULL,
            kontrak_legal_status       VARCHAR(32) NOT NULL DEFAULT 'draft',
            kontrak_legal_alasan_kembali TEXT NULL,
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── po_spk ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.po_spk (
            po_spk_id                  UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            kontrak_id                 UUID NOT NULL,
            po_spk_nominal             NUMERIC(18, 2) NULL,
            po_spk_ruang_lingkup       TEXT NULL,
            po_spk_termin              JSONB NULL,
            po_spk_status              VARCHAR(32) NOT NULL DEFAULT 'draft',
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            approved_by                VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── agreement ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.agreement (
            agreement_id               UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            kontrak_id                 UUID NOT NULL,
            agreement_url              TEXT NULL,
            agreement_tanggal_tanda_tangan DATE NULL,
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── bast ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.bast (
            bast_id                    UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            kontrak_id                 UUID NOT NULL,
            bast_dokumen_url           TEXT NULL,
            bast_dikirim_pada          TIMESTAMPTZ NULL,
            bast_status                VARCHAR(16) NOT NULL DEFAULT 'draft',
            bast_pemeriksa_user_id     VARCHAR(50) NULL,
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            approved_by                VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    -- ── kick_off (Fase 2 DDL) ──
    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.kick_off (
            kick_off_id                UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            kontrak_id                 UUID NOT NULL,
            kick_off_jadwal            TIMESTAMPTZ NULL,
            kick_off_notulen_url       TEXT NULL,
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    PERFORM pg_temp.eproc_kontrak_pk_audit(v_schema, 'kontrak', 'kontrak_id');
    PERFORM pg_temp.eproc_kontrak_pk_audit(v_schema, 'kontrak_versi', 'kontrak_versi_id');
    PERFORM pg_temp.eproc_kontrak_pk_audit(v_schema, 'kontrak_legal', 'kontrak_legal_id');
    PERFORM pg_temp.eproc_kontrak_pk_audit(v_schema, 'po_spk', 'po_spk_id');
    PERFORM pg_temp.eproc_kontrak_pk_audit(v_schema, 'agreement', 'agreement_id');
    PERFORM pg_temp.eproc_kontrak_pk_audit(v_schema, 'bast', 'bast_id');
    PERFORM pg_temp.eproc_kontrak_pk_audit(v_schema, 'kick_off', 'kick_off_id');

    PERFORM pg_temp.eproc_kontrak_add_fk(v_schema, 'kontrak', 'fk_kontrak_paket',
        'paket_id', 'paket', 'paket_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_kontrak_add_fk(v_schema, 'kontrak', 'fk_kontrak_vendor',
        'vendor_id', 'vendor', 'vendor_id', 'ON DELETE RESTRICT');

    PERFORM pg_temp.eproc_kontrak_add_fk(v_schema, 'kontrak_versi', 'fk_kontrak_versi_kontrak',
        'kontrak_id', 'kontrak', 'kontrak_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_kontrak_add_fk(v_schema, 'kontrak_legal', 'fk_kontrak_legal_kontrak',
        'kontrak_id', 'kontrak', 'kontrak_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_kontrak_add_fk(v_schema, 'po_spk', 'fk_po_spk_kontrak',
        'kontrak_id', 'kontrak', 'kontrak_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_kontrak_add_fk(v_schema, 'agreement', 'fk_agreement_kontrak',
        'kontrak_id', 'kontrak', 'kontrak_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_kontrak_add_fk(v_schema, 'bast', 'fk_bast_kontrak',
        'kontrak_id', 'kontrak', 'kontrak_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.eproc_kontrak_add_fk(v_schema, 'bast', 'fk_bast_pemeriksa',
        'bast_pemeriksa_user_id', 'fw_users', 'user_id', 'ON DELETE SET NULL');
    PERFORM pg_temp.eproc_kontrak_add_fk(v_schema, 'kick_off', 'fk_kick_off_kontrak',
        'kontrak_id', 'kontrak', 'kontrak_id', 'ON DELETE CASCADE');

    PERFORM pg_temp.eproc_kontrak_add_chk(v_schema, 'kontrak', 'chk_kontrak_pola_penutupan',
        $expr$kontrak_pola_penutupan IN ('legal_handoff', 'po_spk_agreement_bast', 'simple_spk')$expr$);
    PERFORM pg_temp.eproc_kontrak_add_chk(v_schema, 'kontrak', 'chk_kontrak_status',
        $expr$kontrak_status IN ('draft', 'berjalan', 'selesai', 'dibatalkan')$expr$);
    PERFORM pg_temp.eproc_kontrak_add_chk(v_schema, 'kontrak_versi', 'chk_kontrak_versi_tipe',
        $expr$kontrak_versi_tipe IN ('draft', 'revisi', 'addendum')$expr$);
    PERFORM pg_temp.eproc_kontrak_add_chk(v_schema, 'kontrak_legal', 'chk_kontrak_legal_status',
        $expr$kontrak_legal_status IN ('draft', 'handoff', 'dikembalikan', 'selesai')$expr$);
    PERFORM pg_temp.eproc_kontrak_add_chk(v_schema, 'po_spk', 'chk_po_spk_status',
        $expr$po_spk_status IN ('draft', 'issued', 'aktif', 'selesai')$expr$);
    PERFORM pg_temp.eproc_kontrak_add_chk(v_schema, 'bast', 'chk_bast_status',
        $expr$bast_status IN ('draft', 'submitted', 'approved', 'rejected')$expr$);

    -- MVP: satu kontrak per paket
    PERFORM pg_temp.eproc_kontrak_add_uq(v_schema, 'kontrak', 'uq_kontrak_paket',
        'paket_id');
    PERFORM pg_temp.eproc_kontrak_add_uq(v_schema, 'kontrak_versi', 'uq_kontrak_versi_nomor',
        'kontrak_id, kontrak_versi_nomor');
    PERFORM pg_temp.eproc_kontrak_add_uq(v_schema, 'po_spk', 'uq_po_spk_kontrak',
        'kontrak_id');
    PERFORM pg_temp.eproc_kontrak_add_uq(v_schema, 'agreement', 'uq_agreement_kontrak',
        'kontrak_id');

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_kontrak_tenant
            ON %I.kontrak (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_kontrak_status
            ON %I.kontrak (kontrak_status) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_kontrak_vendor
            ON %I.kontrak (vendor_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_kontrak_selesai
            ON %I.kontrak (kontrak_selesai) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_kontrak_versi_kontrak
            ON %I.kontrak_versi (kontrak_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_kontrak_legal_kontrak
            ON %I.kontrak_legal (kontrak_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_bast_kontrak
            ON %I.bast (kontrak_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_bast_status
            ON %I.bast (bast_status) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_bast_tenant
            ON %I.bast (tenant_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_kick_off_kontrak
            ON %I.kick_off (kontrak_id) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.kontrak IS
            'Objek kontrak per paket (MVP UNIQUE paket_id). Pola: legal_handoff|po_spk_agreement_bast|simple_spk. Status: draft|berjalan|selesai|dibatalkan. Modul: eproc-kontrak (Plan 14).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.po_spk.po_spk_termin IS
            'JSONB Term of Payment (ToP): persentase/nominal/termin; hak ubah dibatasi group di handler.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.bast IS
            'BAST serah terima. Status: draft|submitted|approved|rejected. Juga dapat ditulis Stage eproc-paket (dualitas).' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.kontrak_legal IS
            'Jejak handoff/return Legal (Fase 2). Status: draft|handoff|dikembalikan|selesai.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.kick_off IS
            'Kick Off Meeting (Fase 2 DDL).' $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL tabel kontrak eProcurement diterapkan di schema %.', v_schema;
END $$;
