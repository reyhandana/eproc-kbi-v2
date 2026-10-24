-- =============================================================================
-- 285 — Garansi & pemeliharaan (contract_warranty, warranty_claim)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini : eproc (samakan v_schema_default)
--
-- Prasyarat: 277_contract_execution_ddl.sql (contract, contract_item)
--            tabel vendor dan fw_users
--
-- Tabel contract_warranty:
--   starts_at / ends_at eksplisit. Skrip ini tidak menyalin tanggal BAST.
--   Retensi: retention_amount, retention_status (none|held|released)
--
-- Tabel warranty_claim: klaim, tenggat SLA, catatan penyelesaian
--
-- Idempoten: CREATE IF NOT EXISTS, constraint hanya bila belum ada.
-- JANGAN dijalankan otomatis — eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/285_contract_warranty.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_rel oid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.contract', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.contract tidak ditemukan. Jalankan skrip kontrak terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.contract_item', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.contract_item tidak ditemukan. Jalankan skrip pelaksanaan kontrak terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.vendor', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.vendor tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.contract_warranty (
            contract_warranty_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                  UUID NOT NULL,
            contract_id                UUID NOT NULL,
            contract_item_id           UUID NULL,
            contract_warranty_judul    VARCHAR(255) NOT NULL,
            starts_at                  DATE NOT NULL,
            ends_at                    DATE NOT NULL,
            sla_response_days          INTEGER NOT NULL DEFAULT 3,
            sla_resolve_days           INTEGER NOT NULL DEFAULT 14,
            retention_amount           NUMERIC(18, 2) NULL,
            retention_status           VARCHAR(32) NOT NULL DEFAULT 'none',
            retention_released_at      TIMESTAMPTZ NULL,
            retention_released_by      VARCHAR(50) NULL,
            retention_note             TEXT NULL,
            contract_warranty_status   VARCHAR(32) NOT NULL DEFAULT 'active',
            near_end_notified_at       TIMESTAMPTZ NULL,
            created_by                 VARCHAR(50) NULL,
            updated_by                 VARCHAR(50) NULL,
            created_at                 TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                 TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    v_rel := to_regclass(format('%I.contract_warranty', v_schema));

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_contract_warranty' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT pk_contract_warranty PRIMARY KEY (contract_warranty_id)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_contract_warranty_contract' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT fk_contract_warranty_contract FOREIGN KEY (contract_id) REFERENCES %I.contract (contract_id) ON DELETE CASCADE ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_contract_warranty_item' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT fk_contract_warranty_item FOREIGN KEY (contract_item_id) REFERENCES %I.contract_item (contract_item_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_contract_warranty_released_by' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT fk_contract_warranty_released_by FOREIGN KEY (retention_released_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_contract_warranty_created_by' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT fk_contract_warranty_created_by FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_contract_warranty_updated_by' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT fk_contract_warranty_updated_by FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contract_warranty_range' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT chk_contract_warranty_range CHECK (ends_at >= starts_at)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contract_warranty_status' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT chk_contract_warranty_status CHECK (contract_warranty_status IN (''active'', ''closed''))',
            v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contract_warranty_retention' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT chk_contract_warranty_retention CHECK (retention_status IN (''none'', ''held'', ''released''))',
            v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contract_warranty_amount' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT chk_contract_warranty_amount CHECK (retention_amount IS NULL OR retention_amount >= 0)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contract_warranty_sla' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT chk_contract_warranty_sla CHECK (sla_response_days BETWEEN 1 AND 365 AND sla_resolve_days BETWEEN 1 AND 365)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_contract_warranty_judul' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.contract_warranty ADD CONSTRAINT chk_contract_warranty_judul CHECK (length(btrim(contract_warranty_judul)) > 0)',
            v_schema
        );
    END IF;

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_contract_warranty_contract ON %I.contract_warranty (tenant_id, contract_id)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_contract_warranty_ends ON %I.contract_warranty (tenant_id, ends_at)',
        v_schema
    );

    EXECUTE format(
        'COMMENT ON TABLE %I.contract_warranty IS %L',
        v_schema,
        'Masa garansi/pemeliharaan. starts_at diisi eksplisit dan tidak diturunkan dari tanggal BAST final.'
    );
    EXECUTE format(
        'COMMENT ON COLUMN %I.contract_warranty.starts_at IS %L',
        v_schema,
        'Tanggal mulai menurut kontrak. Bukan tanggal BAST final.'
    );
    EXECUTE format(
        'COMMENT ON COLUMN %I.contract_warranty.ends_at IS %L',
        v_schema,
        'Tanggal akhir masa garansi.'
    );
    EXECUTE format(
        'COMMENT ON COLUMN %I.contract_warranty.retention_status IS %L',
        v_schema,
        'none | held | released'
    );

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %I.warranty_claim (
            warranty_claim_id       UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            contract_warranty_id    UUID NOT NULL,
            contract_id             UUID NOT NULL,
            warranty_claim_judul    VARCHAR(255) NOT NULL,
            warranty_claim_uraian   TEXT NOT NULL,
            warranty_claim_status   VARCHAR(32) NOT NULL DEFAULT 'submitted',
            assigned_vendor_id      UUID NULL,
            sla_response_due        DATE NULL,
            sla_resolve_due         DATE NULL,
            responded_at            TIMESTAMPTZ NULL,
            resolved_at             TIMESTAMPTZ NULL,
            resolution_note         TEXT NULL,
            created_by              VARCHAR(50) NULL,
            updated_by              VARCHAR(50) NULL,
            created_at              TIMESTAMPTZ NULL DEFAULT now(),
            updated_at              TIMESTAMPTZ NULL DEFAULT now()
        )
    $sql$, v_schema);

    v_rel := to_regclass(format('%I.warranty_claim', v_schema));

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_warranty_claim' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.warranty_claim ADD CONSTRAINT pk_warranty_claim PRIMARY KEY (warranty_claim_id)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_warranty_claim_warranty' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.warranty_claim ADD CONSTRAINT fk_warranty_claim_warranty FOREIGN KEY (contract_warranty_id) REFERENCES %I.contract_warranty (contract_warranty_id) ON DELETE CASCADE ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_warranty_claim_contract' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.warranty_claim ADD CONSTRAINT fk_warranty_claim_contract FOREIGN KEY (contract_id) REFERENCES %I.contract (contract_id) ON DELETE CASCADE ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_warranty_claim_vendor' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.warranty_claim ADD CONSTRAINT fk_warranty_claim_vendor FOREIGN KEY (assigned_vendor_id) REFERENCES %I.vendor (vendor_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_warranty_claim_created_by' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.warranty_claim ADD CONSTRAINT fk_warranty_claim_created_by FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_warranty_claim_updated_by' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.warranty_claim ADD CONSTRAINT fk_warranty_claim_updated_by FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_warranty_claim_status' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.warranty_claim ADD CONSTRAINT chk_warranty_claim_status CHECK (warranty_claim_status IN (''submitted'', ''in_progress'', ''resolved'', ''rejected''))',
            v_schema
        );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_warranty_claim_judul' AND conrelid = v_rel) THEN
        EXECUTE format(
            'ALTER TABLE %I.warranty_claim ADD CONSTRAINT chk_warranty_claim_judul CHECK (length(btrim(warranty_claim_judul)) > 0)',
            v_schema
        );
    END IF;

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_warranty_claim_warranty ON %I.warranty_claim (contract_warranty_id)',
        v_schema
    );
    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_warranty_claim_status ON %I.warranty_claim (tenant_id, warranty_claim_status)',
        v_schema
    );

    EXECUTE format(
        'COMMENT ON TABLE %I.warranty_claim IS %L',
        v_schema,
        'Klaim kerusakan selama masa garansi. Tenggat SLA dihitung dari tanggal ajuan.'
    );

    RAISE NOTICE '285: tabel contract_warranty dan warranty_claim siap di schema % (starts_at tidak diisi dari BAST).', v_schema;
END $$;
