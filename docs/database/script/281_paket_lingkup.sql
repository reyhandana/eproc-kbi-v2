-- =============================================================================
-- 281 — Tabel paket_lingkup + FK paket_item.paket_lingkup_id
--
-- Multi ruang lingkup per paket: jenis pengadaan, jenis kontrak, skema PO/SPK,
-- dan assignment item kebutuhan (satu item satu lingkup).
--
-- Schema: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 143/221 (paket, paket_item), 280 (paket_struktur_lingkup)
-- Idempoten:
--   ./script/run-pg-sql.sh docs/database/script/281_paket_lingkup.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.paket', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.paket_lingkup (
            paket_lingkup_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id            UUID NOT NULL,
            paket_id             UUID NOT NULL,
            paket_lingkup_nama   VARCHAR(255) NULL,
            jenis_pengadaan_id   UUID NULL,
            jenis_kontrak        VARCHAR(64) NULL,
            skema_pengikatan     VARCHAR(16) NOT NULL DEFAULT 'po',
            urutan               INTEGER NOT NULL DEFAULT 1,
            created_by           VARCHAR(50) NULL,
            updated_by           VARCHAR(50) NULL,
            approved_by          VARCHAR(50) NULL,
            created_at           TIMESTAMPTZ NULL DEFAULT now(),
            updated_at           TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_paket_lingkup PRIMARY KEY (paket_lingkup_id),
            CONSTRAINT chk_paket_lingkup_skema CHECK (skema_pengikatan IN ('po', 'spk')),
            CONSTRAINT fk_paket_lingkup_paket FOREIGN KEY (paket_id)
                REFERENCES %1$I.paket (paket_id) ON UPDATE CASCADE ON DELETE CASCADE
        )
    $sql$, v_schema);

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_paket_lingkup_paket ON %I.paket_lingkup (tenant_id, paket_id, urutan)',
        v_schema
    );

    EXECUTE format($sql$
        ALTER TABLE %I.paket_item
            ADD COLUMN IF NOT EXISTS paket_lingkup_id UUID NULL
    $sql$, v_schema);

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_paket_item_lingkup'
          AND conrelid = format('%I.paket_item', v_schema)::regclass
    ) THEN
        EXECUTE format($sql$
            ALTER TABLE %I.paket_item
                ADD CONSTRAINT fk_paket_item_lingkup
                FOREIGN KEY (paket_lingkup_id)
                REFERENCES %I.paket_lingkup (paket_lingkup_id)
                ON UPDATE CASCADE ON DELETE SET NULL
        $sql$, v_schema, v_schema);
    END IF;

    EXECUTE format(
        'CREATE INDEX IF NOT EXISTS idx_paket_item_lingkup ON %I.paket_item (paket_lingkup_id)',
        v_schema
    );

    EXECUTE format($sql$
        COMMENT ON TABLE %I.paket_lingkup IS
            'Ruang lingkup paket (mode multi): jenis, kontrak, skema pengikatan, item kebutuhan.'
    $sql$, v_schema);

    RAISE NOTICE '281: paket_lingkup + paket_item.paket_lingkup_id di schema %.', v_schema;
END $$;
