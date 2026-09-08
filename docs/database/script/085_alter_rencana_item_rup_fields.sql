-- =============================================================================
-- 085 — Kolom form paket RUP pada rencana_item
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- Tambah field A–E + rencana_item_status (draft|dikirim|final).
-- Header rencana tetap ada (filter tahun); UI tidak lagi CRUD header.
--
-- Prasyarat: 036 (rencana / rencana_item); master 030/076 untuk FK
-- Idempoten: ADD COLUMN IF NOT EXISTS / cek pg_constraint
-- Eksekusi manual user — jangan dijalankan oleh agent tanpa konfirmasi target + skrip
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_rel oid;
    v_jp_table text;
    v_metode_table text;
    v_status_baru boolean := false;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.rencana_item', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.rencana_item tidak ditemukan. Jalankan skrip 036 terlebih dahulu.', v_schema;
    END IF;

    v_rel := to_regclass(format('%I.rencana_item', v_schema));

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = v_schema
          AND table_name = 'rencana_item'
          AND column_name = 'rencana_item_status'
    ) THEN
        v_status_baru := true;
        EXECUTE format(
            'ALTER TABLE %I.rencana_item ADD COLUMN rencana_item_status VARCHAR(16) NOT NULL DEFAULT %L',
            v_schema, 'draft'
        );
    END IF;

    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_unit VARCHAR(255) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS jenis_pengadaan_id UUID NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_lokasi VARCHAR(255) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_uraian TEXT NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_latar_belakang TEXT NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_tujuan TEXT NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_ruang_lingkup TEXT NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_volume NUMERIC(18,4) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_satuan VARCHAR(64) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_sumber_anggaran VARCHAR(255) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_kode_anggaran VARCHAR(64) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS metode_id UUID NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_jenis_kontrak VARCHAR(64) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_tgl_mulai_pengadaan DATE NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_tgl_target_kontrak DATE NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_tgl_mulai_pelaksanaan DATE NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_tgl_selesai DATE NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_pic VARCHAR(255) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_unit_kerja VARCHAR(255) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.rencana_item ADD COLUMN IF NOT EXISTS rencana_item_catatan TEXT NULL', v_schema);

    -- Migrasi sekali: item di header aktif → dikirim (hanya saat kolom status baru)
    IF v_status_baru THEN
        EXECUTE format(
            $sql$
            UPDATE %I.rencana_item ri
            SET rencana_item_status = 'dikirim'
            FROM %I.rencana r
            WHERE ri.rencana_id = r.rencana_id
              AND r.rencana_status = 'aktif'
            $sql$,
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_rencana_item_status' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            $sql$ ALTER TABLE %I.rencana_item ADD CONSTRAINT chk_rencana_item_status
                CHECK (rencana_item_status IN ('draft', 'dikirim', 'final')) $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_rencana_item_volume' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            $sql$ ALTER TABLE %I.rencana_item ADD CONSTRAINT chk_rencana_item_volume
                CHECK (rencana_item_volume IS NULL OR rencana_item_volume >= 0) $sql$,
            v_schema
        );
    END IF;

    IF to_regclass(format('%I.md_jenis_pengadaan', v_schema)) IS NOT NULL THEN
        v_jp_table := 'md_jenis_pengadaan';
    ELSIF to_regclass(format('%I.jenis_pengadaan', v_schema)) IS NOT NULL THEN
        v_jp_table := 'jenis_pengadaan';
    ELSE
        v_jp_table := NULL;
    END IF;

    IF v_jp_table IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_rencana_item_jenis_pengadaan' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.rencana_item ADD CONSTRAINT fk_rencana_item_jenis_pengadaan
             FOREIGN KEY (jenis_pengadaan_id) REFERENCES %I.%I (jenis_pengadaan_id)
             ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema, v_jp_table
        );
    END IF;

    IF to_regclass(format('%I.md_metode', v_schema)) IS NOT NULL THEN
        v_metode_table := 'md_metode';
    ELSIF to_regclass(format('%I.metode', v_schema)) IS NOT NULL THEN
        v_metode_table := 'metode';
    ELSE
        v_metode_table := NULL;
    END IF;

    IF v_metode_table IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_rencana_item_metode' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.rencana_item ADD CONSTRAINT fk_rencana_item_metode
             FOREIGN KEY (metode_id) REFERENCES %I.%I (metode_id)
             ON DELETE SET NULL ON UPDATE CASCADE',
            v_schema, v_schema, v_metode_table
        );
    END IF;

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_rencana_item_tenant_status
            ON %I.rencana_item (tenant_id, rencana_item_status) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.rencana_item.rencana_item_status IS
            'draft|dikirim|final. Final ditandai nanti dari pengadaan.' $sql$,
        v_schema
    );

    RAISE NOTICE 'Kolom form paket RUP pada rencana_item siap di schema %.', v_schema;
END $$;
