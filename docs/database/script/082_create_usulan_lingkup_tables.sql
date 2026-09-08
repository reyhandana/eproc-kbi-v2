-- =============================================================================
-- 082 — DDL: usulan_lingkup + usulan_lingkup_item (multi ruang lingkup)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- Produces: usulan_lingkup, usulan_lingkup_item
-- Migrasi: teks usulan_detail.usulan_ruang_lingkup → satu baris lingkup
--
-- Prasyarat: 040_create_usulan_tables.sql (tabel usulan, usulan_detail)
-- Idempoten: CREATE IF NOT EXISTS / INSERT WHERE NOT EXISTS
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

    IF to_regclass(format('%I.usulan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.usulan tidak ditemukan. Jalankan skrip 040 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.usulan_lingkup (
            usulan_lingkup_id     UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id             UUID NOT NULL,
            usulan_id             UUID NOT NULL,
            usulan_lingkup_nama   VARCHAR(255) NULL,
            usulan_lingkup_uraian TEXT NULL,
            usulan_lingkup_urutan INT NOT NULL DEFAULT 1,
            created_by            VARCHAR(50) NULL,
            updated_by            VARCHAR(50) NULL,
            approved_by           VARCHAR(50) NULL,
            created_at            TIMESTAMPTZ NULL DEFAULT now(),
            updated_at            TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_usulan_lingkup PRIMARY KEY (usulan_lingkup_id),
            CONSTRAINT fk_usulan_lingkup_usulan
                FOREIGN KEY (usulan_id) REFERENCES %I.usulan (usulan_id) ON DELETE CASCADE,
            CONSTRAINT fk_usulan_lingkup_created_by
                FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE,
            CONSTRAINT fk_usulan_lingkup_updated_by
                FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE,
            CONSTRAINT fk_usulan_lingkup_approved_by
                FOREIGN KEY (approved_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE
        )
        $sql$,
        v_schema, v_schema, v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_usulan_lingkup_usulan
            ON %I.usulan_lingkup (tenant_id, usulan_id, usulan_lingkup_urutan)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.usulan_lingkup_item (
            usulan_lingkup_item_id           UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                        UUID NOT NULL,
            usulan_lingkup_id                UUID NOT NULL,
            usulan_lingkup_item_nama         VARCHAR(255) NULL,
            usulan_lingkup_item_qty          NUMERIC(18,4) NULL,
            usulan_lingkup_item_satuan       VARCHAR(64) NULL,
            usulan_lingkup_item_harga_satuan NUMERIC(18,2) NULL,
            usulan_lingkup_item_subtotal     NUMERIC(18,2) NOT NULL DEFAULT 0,
            usulan_lingkup_item_urutan       INT NOT NULL DEFAULT 1,
            created_by                       VARCHAR(50) NULL,
            updated_by                       VARCHAR(50) NULL,
            approved_by                      VARCHAR(50) NULL,
            created_at                       TIMESTAMPTZ NULL DEFAULT now(),
            updated_at                       TIMESTAMPTZ NULL DEFAULT now(),
            CONSTRAINT pk_usulan_lingkup_item PRIMARY KEY (usulan_lingkup_item_id),
            CONSTRAINT fk_usulan_lingkup_item_lingkup
                FOREIGN KEY (usulan_lingkup_id) REFERENCES %I.usulan_lingkup (usulan_lingkup_id) ON DELETE CASCADE,
            CONSTRAINT chk_usulan_lingkup_item_qty
                CHECK (usulan_lingkup_item_qty IS NULL OR usulan_lingkup_item_qty >= 0),
            CONSTRAINT chk_usulan_lingkup_item_harga
                CHECK (usulan_lingkup_item_harga_satuan IS NULL OR usulan_lingkup_item_harga_satuan >= 0),
            CONSTRAINT fk_usulan_lingkup_item_created_by
                FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE,
            CONSTRAINT fk_usulan_lingkup_item_updated_by
                FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE,
            CONSTRAINT fk_usulan_lingkup_item_approved_by
                FOREIGN KEY (approved_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE
        )
        $sql$,
        v_schema, v_schema, v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        CREATE INDEX IF NOT EXISTS idx_usulan_lingkup_item_lingkup
            ON %I.usulan_lingkup_item (usulan_lingkup_id, usulan_lingkup_item_urutan)
        $sql$,
        v_schema
    );

    -- Teks lingkup lama → satu baris (tanpa item) bila belum ada anak
    EXECUTE format(
        $sql$
        INSERT INTO %I.usulan_lingkup (
            usulan_lingkup_id,
            tenant_id,
            usulan_id,
            usulan_lingkup_nama,
            usulan_lingkup_uraian,
            usulan_lingkup_urutan,
            created_at,
            updated_at
        )
        SELECT
            gen_random_uuid(),
            d.tenant_id,
            d.usulan_id,
            'Lingkup 1',
            d.usulan_ruang_lingkup,
            1,
            COALESCE(d.created_at, now()),
            COALESCE(d.updated_at, now())
        FROM %I.usulan_detail d
        WHERE d.usulan_ruang_lingkup IS NOT NULL
          AND btrim(d.usulan_ruang_lingkup) <> ''
          AND NOT EXISTS (
              SELECT 1 FROM %I.usulan_lingkup l WHERE l.usulan_id = d.usulan_id
          )
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.usulan_lingkup IS
            'Ruang lingkup usulan (1:N). Rincian kebutuhan di usulan_lingkup_item.' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.usulan_lingkup_item IS
            'Baris HPS/OE per ruang lingkup. Subtotal dihitung server; usulan_hps = SUM.' $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL usulan_lingkup diterapkan di schema %.', v_schema;
END $$;
