-- =============================================================================
-- 277 — DDL pelaksanaan kontrak Fase 1 (Contract Management)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- Prasyarat: 053 + 276 (tabel contract, bast) dan 090 (organisasi), fw_users.
--
-- Perubahan:
--   • contract: kolom pelaksanaan (judul, jenis, unit pemilik, PIC, metode
--     progres/bayar, nilai awal & berjalan, garansi, mata uang, catatan pajak)
--   • bast: jenis (default closure), lingkup, nomor, handover, versi, kunci
--     status diperlebar agar nilai pelaksanaan (awaiting_approval, voided) sah
--     tanpa membuang status penutupan lama
--   • Tabel F1: contract_item, contract_milestone, progress_report,
--     progress_verification, contract_payment_term, payment_term_requirement,
--     payment_request, payment_transaction (UNIQUE tenant + external id),
--     handover_request, handover_item, handover_inspection, inspection_finding,
--     contract_document
--
-- Uang: NUMERIC(18,2). PK: UUID DEFAULT gen_random_uuid().
-- Idempoten: CREATE IF NOT EXISTS, ADD COLUMN IF NOT EXISTS, constraint/index
-- hanya bila belum ada.
-- Eksekusi hanya setelah konfirmasi (rule 23) — jangan dijalankan otomatis:
--   ./script/run-pg-sql.sh docs/database/script/277_contract_execution_ddl.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_bast oid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.contract', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.contract tidak ditemukan. Jalankan skrip 053 dan 276 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.bast', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.bast tidak ditemukan. Jalankan skrip 053 dan 276 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.organisasi', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.organisasi tidak ditemukan. Jalankan skrip 090 terlebih dahulu.', v_schema;
    END IF;

    -- ── helper constraint (idempoten, nama unik per tabel) ──
    EXECUTE $create$
    CREATE OR REPLACE FUNCTION pg_temp.cm_pk_audit(p_schema text, p_table text, p_pk text)
    RETURNS void LANGUAGE plpgsql AS $fn$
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
        FOREACH v_col IN ARRAY ARRAY['created_by', 'updated_by']
        LOOP
            IF NOT EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = p_schema AND table_name = p_table AND column_name = v_col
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
    CREATE OR REPLACE FUNCTION pg_temp.cm_add_fk(
        p_schema text, p_table text, p_conname text,
        p_cols text, p_ref_table text, p_ref_cols text, p_on_delete text
    ) RETURNS void LANGUAGE plpgsql AS $fn$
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
    CREATE OR REPLACE FUNCTION pg_temp.cm_add_chk(
        p_schema text, p_table text, p_conname text, p_expr text
    ) RETURNS void LANGUAGE plpgsql AS $fn$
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
    CREATE OR REPLACE FUNCTION pg_temp.cm_add_uq(
        p_schema text, p_table text, p_conname text, p_cols text
    ) RETURNS void LANGUAGE plpgsql AS $fn$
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

    -- ── 1. Perluasan contract ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.contract
            ADD COLUMN IF NOT EXISTS contract_title        VARCHAR(255) NULL,
            ADD COLUMN IF NOT EXISTS contract_type         VARCHAR(32) NULL,
            ADD COLUMN IF NOT EXISTS owner_unit_id         UUID NULL,
            ADD COLUMN IF NOT EXISTS pic_user_id           VARCHAR(50) NULL,
            ADD COLUMN IF NOT EXISTS progress_method       VARCHAR(32) NULL,
            ADD COLUMN IF NOT EXISTS payment_method        VARCHAR(32) NULL,
            ADD COLUMN IF NOT EXISTS initial_value         NUMERIC(18, 2) NULL,
            ADD COLUMN IF NOT EXISTS current_value         NUMERIC(18, 2) NULL,
            ADD COLUMN IF NOT EXISTS contract_garansi_mulai   DATE NULL,
            ADD COLUMN IF NOT EXISTS contract_garansi_selesai DATE NULL,
            ADD COLUMN IF NOT EXISTS contract_mata_uang    VARCHAR(3) NULL,
            ADD COLUMN IF NOT EXISTS contract_pajak_catatan TEXT NULL
    $sql$, v_schema);

    -- Isi nilai pelaksanaan dari nilai penutupan hanya bila masih kosong.
    EXECUTE format($sql$
        UPDATE %1$I.contract
        SET initial_value = contract_nilai
        WHERE initial_value IS NULL
          AND contract_nilai IS NOT NULL
          AND contract_nilai >= 0
    $sql$, v_schema);

    EXECUTE format($sql$
        UPDATE %1$I.contract
        SET current_value = COALESCE(initial_value, contract_nilai)
        WHERE current_value IS NULL
          AND COALESCE(initial_value, contract_nilai) IS NOT NULL
          AND COALESCE(initial_value, contract_nilai) >= 0
    $sql$, v_schema);

    PERFORM pg_temp.cm_add_fk(v_schema, 'contract', 'fk_contract_owner_unit',
        'owner_unit_id', 'organisasi', 'organisasi_id', 'ON DELETE SET NULL');
    PERFORM pg_temp.cm_add_fk(v_schema, 'contract', 'fk_contract_pic_user',
        'pic_user_id', 'fw_users', 'user_id', 'ON DELETE SET NULL');

    PERFORM pg_temp.cm_add_chk(v_schema, 'contract', 'chk_contract_type',
        $expr$contract_type IS NULL OR contract_type IN ('barang', 'jasa', 'konstruksi')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'contract', 'chk_contract_progress_method',
        $expr$progress_method IS NULL OR progress_method IN ('weighted_milestone', 'volume', 'deliverable')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'contract', 'chk_contract_payment_method',
        $expr$payment_method IS NULL OR payment_method IN ('lump_sum', 'term', 'progress', 'as_contract')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'contract', 'chk_contract_execution_value',
        $expr$(initial_value IS NULL OR initial_value >= 0) AND (current_value IS NULL OR current_value >= 0)$expr$);

    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_contract_owner_unit ON %I.contract (owner_unit_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_contract_pic_user ON %I.contract (pic_user_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_contract_type ON %I.contract (contract_type) $sql$, v_schema);

    EXECUTE format($sql$ COMMENT ON COLUMN %I.contract.contract_title IS %L $sql$, v_schema,
        'Judul kontrak pelaksanaan');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.contract.contract_type IS %L $sql$, v_schema,
        'Jenis: barang | jasa | konstruksi');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.contract.owner_unit_id IS %L $sql$, v_schema,
        'Unit pemilik pelaksanaan; mengacu ke organisasi.organisasi_id');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.contract.pic_user_id IS %L $sql$, v_schema,
        'PIC internal kontrak (fw_users.user_id)');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.contract.progress_method IS %L $sql$, v_schema,
        'Pengukuran progres: weighted_milestone | volume | deliverable');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.contract.payment_method IS %L $sql$, v_schema,
        'Skema bayar: lump_sum | term | progress | as_contract');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.contract.initial_value IS %L $sql$, v_schema,
        'Nilai kontrak awal');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.contract.current_value IS %L $sql$, v_schema,
        'Nilai kontrak berjalan setelah perubahan');

    -- ── 2. Tabel Fase 1 ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.contract_item (
            contract_item_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id              UUID NOT NULL,
            contract_id            UUID NOT NULL,
            contract_item_uraian   TEXT NOT NULL,
            contract_item_qty      NUMERIC(18, 4) NULL,
            contract_item_satuan   VARCHAR(32) NULL,
            contract_item_harga    NUMERIC(18, 2) NULL,
            contract_item_nilai    NUMERIC(18, 2) NULL,
            contract_item_urutan   INTEGER NULL,
            source_item_id         UUID NULL,
            created_by             VARCHAR(50) NULL,
            updated_by             VARCHAR(50) NULL,
            created_at             TIMESTAMPTZ NULL DEFAULT now(),
            updated_at             TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.contract_milestone (
            contract_milestone_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                      UUID NOT NULL,
            contract_id                    UUID NOT NULL,
            contract_milestone_judul       VARCHAR(255) NOT NULL,
            contract_milestone_bobot       NUMERIC(7, 2) NOT NULL DEFAULT 0,
            contract_milestone_mulai       DATE NULL,
            contract_milestone_selesai     DATE NULL,
            contract_milestone_jatuh_tempo DATE NULL,
            contract_milestone_status      VARCHAR(32) NOT NULL DEFAULT 'not_started',
            contract_milestone_aktif       BOOLEAN NOT NULL DEFAULT true,
            contract_milestone_urutan      INTEGER NULL,
            pic_user_id                    VARCHAR(50) NULL,
            contract_milestone_deliverable TEXT NULL,
            created_by                     VARCHAR(50) NULL,
            updated_by                     VARCHAR(50) NULL,
            created_at                     TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                     TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.progress_report (
            progress_report_id        UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                 UUID NOT NULL,
            contract_id               UUID NOT NULL,
            contract_milestone_id     UUID NULL,
            progress_report_nomor     VARCHAR(50) NULL,
            progress_report_periode   DATE NULL,
            progress_report_klaim     NUMERIC(7, 2) NULL,
            progress_report_volume    NUMERIC(18, 4) NULL,
            progress_report_uraian    TEXT NULL,
            progress_report_bukti_url TEXT NULL,
            progress_report_status    VARCHAR(32) NOT NULL DEFAULT 'draft',
            progress_report_versi     INTEGER NOT NULL DEFAULT 1,
            progress_report_induk_id  UUID NULL,
            submitted_by              VARCHAR(50) NULL,
            created_by                VARCHAR(50) NULL,
            updated_by                VARCHAR(50) NULL,
            created_at                TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.progress_verification (
            progress_verification_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                      UUID NOT NULL,
            contract_id                    UUID NOT NULL,
            progress_report_id             UUID NOT NULL,
            progress_verification_progres  NUMERIC(7, 2) NULL,
            progress_verification_keputusan VARCHAR(32) NOT NULL,
            progress_verification_catatan  TEXT NULL,
            verified_by                    VARCHAR(50) NULL,
            verified_at                    TIMESTAMPTZ NULL,
            created_by                     VARCHAR(50) NULL,
            updated_by                     VARCHAR(50) NULL,
            created_at                     TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                     TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.contract_payment_term (
            contract_payment_term_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                         UUID NOT NULL,
            contract_id                       UUID NOT NULL,
            contract_payment_term_urutan      INTEGER NOT NULL,
            contract_payment_term_tipe        VARCHAR(32) NOT NULL DEFAULT 'term',
            contract_payment_term_persen      NUMERIC(7, 2) NULL,
            contract_payment_term_nilai       NUMERIC(18, 2) NULL,
            contract_payment_term_jatuh_tempo DATE NULL,
            contract_payment_term_status      VARCHAR(32) NOT NULL DEFAULT 'scheduled',
            created_by                        VARCHAR(50) NULL,
            updated_by                        VARCHAR(50) NULL,
            created_at                        TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                        TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.payment_term_requirement (
            payment_term_requirement_id      UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                        UUID NOT NULL,
            contract_id                      UUID NOT NULL,
            contract_payment_term_id         UUID NOT NULL,
            payment_term_requirement_tipe    VARCHAR(32) NOT NULL,
            payment_term_requirement_ref_id  UUID NULL,
            payment_term_requirement_status  VARCHAR(32) NULL,
            payment_term_requirement_catatan TEXT NULL,
            created_by                       VARCHAR(50) NULL,
            updated_by                       VARCHAR(50) NULL,
            created_at                       TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                       TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.payment_request (
            payment_request_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                   UUID NOT NULL,
            contract_id                 UUID NOT NULL,
            contract_payment_term_id    UUID NULL,
            payment_request_nomor       VARCHAR(100) NULL,
            payment_request_tanggal     DATE NULL,
            payment_request_klaim       NUMERIC(18, 2) NULL,
            payment_request_disetujui   NUMERIC(18, 2) NULL,
            payment_request_status      VARCHAR(32) NOT NULL DEFAULT 'draft',
            created_by                  VARCHAR(50) NULL,
            updated_by                  VARCHAR(50) NULL,
            created_at                  TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                  TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.payment_transaction (
            payment_transaction_id           UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                        UUID NOT NULL,
            contract_id                      UUID NOT NULL,
            payment_request_id               UUID NOT NULL,
            external_transaction_id          VARCHAR(128) NOT NULL,
            payment_transaction_nilai        NUMERIC(18, 2) NOT NULL,
            payment_transaction_dibayar_pada TIMESTAMPTZ NULL,
            payment_transaction_status       VARCHAR(32) NOT NULL DEFAULT 'pending',
            created_by                       VARCHAR(50) NULL,
            updated_by                       VARCHAR(50) NULL,
            created_at                       TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                       TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.handover_request (
            handover_request_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                    UUID NOT NULL,
            contract_id                  UUID NOT NULL,
            handover_request_tipe        VARCHAR(32) NOT NULL DEFAULT 'final',
            handover_request_diajukan_pada TIMESTAMPTZ NULL,
            requested_by                 VARCHAR(50) NULL,
            handover_request_jadwal      TIMESTAMPTZ NULL,
            handover_request_status      VARCHAR(32) NOT NULL DEFAULT 'submitted',
            created_by                   VARCHAR(50) NULL,
            updated_by                   VARCHAR(50) NULL,
            created_at                   TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                   TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.handover_item (
            handover_item_id            UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                   UUID NOT NULL,
            contract_id                 UUID NOT NULL,
            handover_request_id         UUID NOT NULL,
            contract_item_id            UUID NULL,
            contract_milestone_id       UUID NULL,
            handover_item_qty_minta     NUMERIC(18, 4) NULL,
            handover_item_qty_terima    NUMERIC(18, 4) NULL,
            created_by                  VARCHAR(50) NULL,
            updated_by                  VARCHAR(50) NULL,
            created_at                  TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                  TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.handover_inspection (
            handover_inspection_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                    UUID NOT NULL,
            contract_id                  UUID NOT NULL,
            handover_request_id          UUID NOT NULL,
            inspector_user_id            VARCHAR(50) NULL,
            handover_inspection_pada     TIMESTAMPTZ NULL,
            handover_inspection_hasil    VARCHAR(32) NULL,
            handover_inspection_catatan  TEXT NULL,
            created_by                   VARCHAR(50) NULL,
            updated_by                   VARCHAR(50) NULL,
            created_at                   TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                   TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.inspection_finding (
            inspection_finding_id          UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                      UUID NOT NULL,
            contract_id                    UUID NOT NULL,
            handover_inspection_id         UUID NOT NULL,
            inspection_finding_uraian      TEXT NOT NULL,
            inspection_finding_tingkat     VARCHAR(16) NOT NULL DEFAULT 'major',
            inspection_finding_jatuh_tempo DATE NULL,
            inspection_finding_status      VARCHAR(32) NOT NULL DEFAULT 'open',
            created_by                     VARCHAR(50) NULL,
            updated_by                     VARCHAR(50) NULL,
            created_at                     TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                     TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.contract_document (
            contract_document_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                UUID NOT NULL,
            contract_id              UUID NOT NULL,
            contract_document_tipe   VARCHAR(64) NOT NULL,
            contract_document_nama   VARCHAR(255) NULL,
            contract_document_url    TEXT NULL,
            contract_document_versi  INTEGER NOT NULL DEFAULT 1,
            contract_document_final  BOOLEAN NOT NULL DEFAULT false,
            uploaded_by              VARCHAR(50) NULL,
            created_by               VARCHAR(50) NULL,
            updated_by               VARCHAR(50) NULL,
            created_at               TIMESTAMPTZ NULL DEFAULT now(),
            updated_at               TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    -- ── 3. PK + audit ──
    PERFORM pg_temp.cm_pk_audit(v_schema, 'contract_item', 'contract_item_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'contract_milestone', 'contract_milestone_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'progress_report', 'progress_report_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'progress_verification', 'progress_verification_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'contract_payment_term', 'contract_payment_term_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'payment_term_requirement', 'payment_term_requirement_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'payment_request', 'payment_request_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'payment_transaction', 'payment_transaction_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'handover_request', 'handover_request_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'handover_item', 'handover_item_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'handover_inspection', 'handover_inspection_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'inspection_finding', 'inspection_finding_id');
    PERFORM pg_temp.cm_pk_audit(v_schema, 'contract_document', 'contract_document_id');

    -- ── 4. FK bisnis ──
    PERFORM pg_temp.cm_add_fk(v_schema, 'contract_item', 'fk_contract_item_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'contract_milestone', 'fk_contract_milestone_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'contract_milestone', 'fk_contract_milestone_pic',
        'pic_user_id', 'fw_users', 'user_id', 'ON DELETE SET NULL');

    PERFORM pg_temp.cm_add_fk(v_schema, 'progress_report', 'fk_progress_report_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'progress_report', 'fk_progress_report_milestone',
        'contract_milestone_id', 'contract_milestone', 'contract_milestone_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'progress_report', 'fk_progress_report_induk',
        'progress_report_induk_id', 'progress_report', 'progress_report_id', 'ON DELETE SET NULL');
    PERFORM pg_temp.cm_add_fk(v_schema, 'progress_report', 'fk_progress_report_submitted_by',
        'submitted_by', 'fw_users', 'user_id', 'ON DELETE SET NULL');

    PERFORM pg_temp.cm_add_fk(v_schema, 'progress_verification', 'fk_progress_verification_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'progress_verification', 'fk_progress_verification_report',
        'progress_report_id', 'progress_report', 'progress_report_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'progress_verification', 'fk_progress_verification_verified_by',
        'verified_by', 'fw_users', 'user_id', 'ON DELETE SET NULL');

    PERFORM pg_temp.cm_add_fk(v_schema, 'contract_payment_term', 'fk_contract_payment_term_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_uq(v_schema, 'contract_payment_term', 'uq_contract_payment_term_urutan',
        'contract_id, contract_payment_term_urutan');

    PERFORM pg_temp.cm_add_fk(v_schema, 'payment_term_requirement', 'fk_payment_term_requirement_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'payment_term_requirement', 'fk_payment_term_requirement_term',
        'contract_payment_term_id', 'contract_payment_term', 'contract_payment_term_id', 'ON DELETE CASCADE');

    PERFORM pg_temp.cm_add_fk(v_schema, 'payment_request', 'fk_payment_request_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'payment_request', 'fk_payment_request_term',
        'contract_payment_term_id', 'contract_payment_term', 'contract_payment_term_id', 'ON DELETE SET NULL');

    PERFORM pg_temp.cm_add_fk(v_schema, 'payment_transaction', 'fk_payment_transaction_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'payment_transaction', 'fk_payment_transaction_request',
        'payment_request_id', 'payment_request', 'payment_request_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_uq(v_schema, 'payment_transaction', 'uq_payment_transaction_external',
        'tenant_id, external_transaction_id');

    PERFORM pg_temp.cm_add_fk(v_schema, 'handover_request', 'fk_handover_request_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'handover_request', 'fk_handover_request_requested_by',
        'requested_by', 'fw_users', 'user_id', 'ON DELETE SET NULL');

    PERFORM pg_temp.cm_add_fk(v_schema, 'handover_item', 'fk_handover_item_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'handover_item', 'fk_handover_item_request',
        'handover_request_id', 'handover_request', 'handover_request_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'handover_item', 'fk_handover_item_item',
        'contract_item_id', 'contract_item', 'contract_item_id', 'ON DELETE SET NULL');
    PERFORM pg_temp.cm_add_fk(v_schema, 'handover_item', 'fk_handover_item_milestone',
        'contract_milestone_id', 'contract_milestone', 'contract_milestone_id', 'ON DELETE SET NULL');

    PERFORM pg_temp.cm_add_fk(v_schema, 'handover_inspection', 'fk_handover_inspection_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'handover_inspection', 'fk_handover_inspection_request',
        'handover_request_id', 'handover_request', 'handover_request_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'handover_inspection', 'fk_handover_inspection_inspector',
        'inspector_user_id', 'fw_users', 'user_id', 'ON DELETE SET NULL');

    PERFORM pg_temp.cm_add_fk(v_schema, 'inspection_finding', 'fk_inspection_finding_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'inspection_finding', 'fk_inspection_finding_inspection',
        'handover_inspection_id', 'handover_inspection', 'handover_inspection_id', 'ON DELETE CASCADE');

    PERFORM pg_temp.cm_add_fk(v_schema, 'contract_document', 'fk_contract_document_contract',
        'contract_id', 'contract', 'contract_id', 'ON DELETE CASCADE');
    PERFORM pg_temp.cm_add_fk(v_schema, 'contract_document', 'fk_contract_document_uploaded_by',
        'uploaded_by', 'fw_users', 'user_id', 'ON DELETE SET NULL');

    -- ── 5. CHECK status & angka ──
    PERFORM pg_temp.cm_add_chk(v_schema, 'contract_item', 'chk_contract_item_nilai',
        $expr$(contract_item_harga IS NULL OR contract_item_harga >= 0) AND (contract_item_nilai IS NULL OR contract_item_nilai >= 0) AND (contract_item_qty IS NULL OR contract_item_qty >= 0)$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'contract_milestone', 'chk_contract_milestone_bobot',
        $expr$contract_milestone_bobot >= 0 AND contract_milestone_bobot <= 100$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'contract_milestone', 'chk_contract_milestone_status',
        $expr$contract_milestone_status IN ('not_started', 'in_progress', 'awaiting_verification', 'revision_required', 'verified', 'completed')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'progress_report', 'chk_progress_report_status',
        $expr$progress_report_status IN ('draft', 'submitted', 'under_review', 'revision_required', 'approved', 'rejected')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'progress_report', 'chk_progress_report_klaim',
        $expr$progress_report_klaim IS NULL OR (progress_report_klaim >= 0 AND progress_report_klaim <= 100)$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'progress_verification', 'chk_progress_verification_keputusan',
        $expr$progress_verification_keputusan IN ('accepted', 'partial', 'revision_required', 'rejected')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'progress_verification', 'chk_progress_verification_progres',
        $expr$progress_verification_progres IS NULL OR (progress_verification_progres >= 0 AND progress_verification_progres <= 100)$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'contract_payment_term', 'chk_contract_payment_term_tipe',
        $expr$contract_payment_term_tipe IN ('advance', 'term', 'retention', 'other')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'contract_payment_term', 'chk_contract_payment_term_status',
        $expr$contract_payment_term_status IN ('scheduled', 'eligible', 'invoiced', 'partially_paid', 'paid', 'on_hold')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'contract_payment_term', 'chk_contract_payment_term_angka',
        $expr$(contract_payment_term_persen IS NULL OR (contract_payment_term_persen >= 0 AND contract_payment_term_persen <= 100)) AND (contract_payment_term_nilai IS NULL OR contract_payment_term_nilai >= 0)$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'payment_term_requirement', 'chk_payment_term_requirement_tipe',
        $expr$payment_term_requirement_tipe IN ('milestone', 'progress', 'bast', 'document', 'manual')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'payment_request', 'chk_payment_request_status',
        $expr$payment_request_status IN ('draft', 'submitted', 'under_review', 'revision_required', 'approved', 'rejected', 'cancelled')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'payment_request', 'chk_payment_request_nilai',
        $expr$(payment_request_klaim IS NULL OR payment_request_klaim >= 0) AND (payment_request_disetujui IS NULL OR payment_request_disetujui >= 0)$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'payment_transaction', 'chk_payment_transaction_status',
        $expr$payment_transaction_status IN ('pending', 'processing', 'paid', 'failed', 'reversed')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'payment_transaction', 'chk_payment_transaction_nilai',
        $expr$payment_transaction_nilai >= 0$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'handover_request', 'chk_handover_request_tipe',
        $expr$handover_request_tipe IN ('partial', 'milestone', 'final', 'pho', 'fho')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'handover_request', 'chk_handover_request_status',
        $expr$handover_request_status IN ('submitted', 'scheduled', 'inspecting', 'rectification_required', 'accepted', 'rejected')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'handover_inspection', 'chk_handover_inspection_hasil',
        $expr$handover_inspection_hasil IS NULL OR handover_inspection_hasil IN ('accepted', 'rectification_required', 'rejected')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'inspection_finding', 'chk_inspection_finding_tingkat',
        $expr$inspection_finding_tingkat IN ('minor', 'major', 'blocker')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'inspection_finding', 'chk_inspection_finding_status',
        $expr$inspection_finding_status IN ('open', 'resolved', 'waived')$expr$);

    -- ── 6. Indeks contract_id, status, tanggal ──
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_contract_item_contract ON %I.contract_item (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_contract_milestone_contract ON %I.contract_milestone (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_contract_milestone_status ON %I.contract_milestone (contract_milestone_status) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_contract_milestone_jatuh_tempo ON %I.contract_milestone (contract_milestone_jatuh_tempo) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_progress_report_contract ON %I.progress_report (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_progress_report_status ON %I.progress_report (progress_report_status) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_progress_report_periode ON %I.progress_report (progress_report_periode) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_progress_verification_contract ON %I.progress_verification (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_progress_verification_report ON %I.progress_verification (progress_report_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_contract_payment_term_contract ON %I.contract_payment_term (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_contract_payment_term_status ON %I.contract_payment_term (contract_payment_term_status) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_contract_payment_term_jatuh_tempo ON %I.contract_payment_term (contract_payment_term_jatuh_tempo) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_payment_term_requirement_contract ON %I.payment_term_requirement (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_payment_term_requirement_term ON %I.payment_term_requirement (contract_payment_term_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_payment_request_contract ON %I.payment_request (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_payment_request_status ON %I.payment_request (payment_request_status) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_payment_request_tanggal ON %I.payment_request (payment_request_tanggal) $sql$, v_schema);
    EXECUTE format($sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_request_tenant_nomor
            ON %I.payment_request (tenant_id, payment_request_nomor)
            WHERE payment_request_nomor IS NOT NULL
    $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_payment_transaction_contract ON %I.payment_transaction (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_payment_transaction_status ON %I.payment_transaction (payment_transaction_status) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_payment_transaction_dibayar ON %I.payment_transaction (payment_transaction_dibayar_pada) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_handover_request_contract ON %I.handover_request (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_handover_request_status ON %I.handover_request (handover_request_status) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_handover_request_jadwal ON %I.handover_request (handover_request_jadwal) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_handover_item_contract ON %I.handover_item (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_handover_item_request ON %I.handover_item (handover_request_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_handover_inspection_contract ON %I.handover_inspection (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_handover_inspection_pada ON %I.handover_inspection (handover_inspection_pada) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_inspection_finding_contract ON %I.inspection_finding (contract_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_inspection_finding_status ON %I.inspection_finding (inspection_finding_status) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_inspection_finding_jatuh_tempo ON %I.inspection_finding (inspection_finding_jatuh_tempo) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_contract_document_contract ON %I.contract_document (contract_id) $sql$, v_schema);

    -- ── 7. Perluasan bast (setelah handover_request ada) ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.bast
            ADD COLUMN IF NOT EXISTS bast_jenis VARCHAR(16) NOT NULL DEFAULT 'closure',
            ADD COLUMN IF NOT EXISTS bast_lingkup VARCHAR(32) NULL,
            ADD COLUMN IF NOT EXISTS bast_nomor VARCHAR(100) NULL,
            ADD COLUMN IF NOT EXISTS handover_request_id UUID NULL,
            ADD COLUMN IF NOT EXISTS bast_versi INTEGER NOT NULL DEFAULT 1,
            ADD COLUMN IF NOT EXISTS bast_terkunci BOOLEAN NOT NULL DEFAULT false
    $sql$, v_schema);

    EXECUTE format($sql$
        ALTER TABLE %1$I.bast
            ALTER COLUMN bast_status TYPE VARCHAR(32)
    $sql$, v_schema);

    v_bast := to_regclass(format('%I.bast', v_schema));
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = v_bast
          AND conname = 'chk_bast_status'
          AND pg_get_constraintdef(oid) NOT LIKE '%voided%'
    ) THEN
        EXECUTE format('ALTER TABLE %I.bast DROP CONSTRAINT chk_bast_status', v_schema);
    END IF;

    PERFORM pg_temp.cm_add_chk(v_schema, 'bast', 'chk_bast_status',
        $expr$bast_status IN ('draft', 'submitted', 'approved', 'rejected', 'awaiting_approval', 'voided')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'bast', 'chk_bast_jenis',
        $expr$bast_jenis IN ('closure', 'execution')$expr$);
    PERFORM pg_temp.cm_add_chk(v_schema, 'bast', 'chk_bast_lingkup',
        $expr$bast_lingkup IS NULL OR bast_lingkup IN ('partial', 'final', 'milestone', 'pho', 'fho')$expr$);

    PERFORM pg_temp.cm_add_fk(v_schema, 'bast', 'fk_bast_handover_request',
        'handover_request_id', 'handover_request', 'handover_request_id', 'ON DELETE SET NULL');

    EXECUTE format($sql$
        CREATE UNIQUE INDEX IF NOT EXISTS uq_bast_tenant_nomor
            ON %I.bast (tenant_id, bast_nomor)
            WHERE bast_nomor IS NOT NULL
    $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_bast_jenis ON %I.bast (bast_jenis) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_bast_handover_request ON %I.bast (handover_request_id) $sql$, v_schema);
    EXECUTE format($sql$ CREATE INDEX IF NOT EXISTS idx_bast_contract ON %I.bast (contract_id) $sql$, v_schema);

    EXECUTE format($sql$ COMMENT ON COLUMN %I.bast.bast_jenis IS %L $sql$, v_schema,
        'closure = BAST penutupan paket; execution = BAST pelaksanaan. Default closure agar data lama tetap penutupan.');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.bast.bast_lingkup IS %L $sql$, v_schema,
        'partial | final | milestone | pho | fho');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.bast.bast_nomor IS %L $sql$, v_schema,
        'Nomor BAST, unik per tenant bila terisi');
    EXECUTE format($sql$ COMMENT ON COLUMN %I.bast.bast_terkunci IS %L $sql$, v_schema,
        'Dokumen final tidak disunting; koreksi lewat versi baru');

    RAISE NOTICE '277: DDL pelaksanaan kontrak siap di schema % (idempoten).', v_schema;
END $$;
