-- =============================================================================
-- 367 — DDL domain: tabel paket_agenda (jadwal/agenda per paket)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- Produces: paket_agenda + PK/FK/CHECK/index
--
-- Prasyarat: fw_users, paket, paket_tahap (042_create_paket_tables.sql)
-- Idempoten: CREATE IF NOT EXISTS / cek pg_constraint sebelum ADD
-- Eksekusi manual user — jangan dijalankan oleh agent tanpa konfirmasi
--   ./script/run-pg-sql.sh docs/database/script/367_create_paket_agenda.sql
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

    IF to_regclass(format('%I.fw_users', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_users tidak ditemukan. Restore DDL framework terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.paket', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket tidak ditemukan. Jalankan skrip 042 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.paket_tahap', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket_tahap tidak ditemukan. Jalankan skrip 042 terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.paket_agenda (
            paket_agenda_id         UUID NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               UUID NOT NULL,
            paket_id                UUID NOT NULL,
            paket_tahap_id          UUID NULL,
            paket_agenda_judul      TEXT NOT NULL,
            paket_agenda_uraian     TEXT NULL,
            paket_agenda_mulai      TIMESTAMPTZ NOT NULL,
            paket_agenda_selesai    TIMESTAMPTZ NOT NULL,
            paket_agenda_all_day    BOOLEAN NOT NULL DEFAULT FALSE,
            paket_agenda_warna      VARCHAR(16) NULL,
            created_by              TEXT NULL,
            updated_by              TEXT NULL,
            created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        $sql$,
        v_schema
    );

    v_rel := to_regclass(format('%I.paket_agenda', v_schema));

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_paket_agenda' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_agenda ADD CONSTRAINT pk_paket_agenda PRIMARY KEY (paket_agenda_id)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_paket_agenda_mulai_selesai' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_agenda ADD CONSTRAINT chk_paket_agenda_mulai_selesai CHECK (paket_agenda_selesai >= paket_agenda_mulai)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_paket_agenda_paket' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_agenda ADD CONSTRAINT fk_paket_agenda_paket
             FOREIGN KEY (paket_id) REFERENCES %I.paket (paket_id) ON DELETE CASCADE ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_paket_agenda_paket_tahap' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_agenda ADD CONSTRAINT fk_paket_agenda_paket_tahap
             FOREIGN KEY (paket_tahap_id) REFERENCES %I.paket_tahap (paket_tahap_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_paket_agenda_created_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_agenda ADD CONSTRAINT fk_paket_agenda_created_by
             FOREIGN KEY (created_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_paket_agenda_updated_by' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_agenda ADD CONSTRAINT fk_paket_agenda_updated_by
             FOREIGN KEY (updated_by) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_paket_agenda_tenant_mulai
            ON %I.paket_agenda (tenant_id, paket_agenda_mulai) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_paket_agenda_paket
            ON %I.paket_agenda (paket_id) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.paket_agenda IS
            'Agenda/jadwal kegiatan per paket pengadaan. Modul: paket-agenda.' $sql$,
        v_schema
    );

    RAISE NOTICE 'DDL tabel paket_agenda diterapkan di schema %.', v_schema;
END $$;
