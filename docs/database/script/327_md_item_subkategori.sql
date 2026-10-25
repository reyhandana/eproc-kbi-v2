-- =============================================================================
-- 327 — md_item bertingkat (kelompok / subkategori) tetap terikat jenis pengadaan
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (dibaca run-pg-sql sebagai app.schema)
-- Prasyarat: 186 (md_item), 270 (jenis_pengadaan_id), 188 (modul master-item)
--
-- Perubahan:
--   1) parent_item_id — induk di pohon yang sama (null = level atas)
--   2) item_tipe — kelompok (pengelompokan) atau item (bisa dipilih di transaksi)
--   3) item_urut — urutan di antara saudara; nomor 1 / 1.1 / 1.1.1 dihitung aplikasi
--   4) Deskripsi modul diselaraskan
--
-- Anak mewarisi jenis pengadaan induk (diterapkan di handler, bukan trigger).
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/327_md_item_subkategori.sql
-- Setelah sukses: restart API bila proses tidak memuat ulang handler.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel oid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.md_item', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_item tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ ALTER TABLE %I.md_item ADD COLUMN IF NOT EXISTS parent_item_id UUID NULL $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ ALTER TABLE %I.md_item ADD COLUMN IF NOT EXISTS item_tipe VARCHAR(16) NOT NULL DEFAULT 'item' $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ ALTER TABLE %I.md_item ADD COLUMN IF NOT EXISTS item_urut INTEGER NOT NULL DEFAULT 0 $sql$,
        v_schema
    );

    v_rel := to_regclass(format('%I.md_item', v_schema));

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_item_tipe' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.md_item
              ADD CONSTRAINT ck_md_item_tipe
              CHECK (item_tipe IN ('kelompok', 'item'))
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_item_parent_self' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.md_item
              ADD CONSTRAINT ck_md_item_parent_self
              CHECK (parent_item_id IS NULL OR parent_item_id <> item_id)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_item_urut_nonneg' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.md_item
              ADD CONSTRAINT ck_md_item_urut_nonneg
              CHECK (item_urut >= 0)
            $sql$,
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_item_parent' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.md_item
              ADD CONSTRAINT fk_md_item_parent
              FOREIGN KEY (parent_item_id)
              REFERENCES %I.md_item (item_id)
              ON UPDATE CASCADE ON DELETE RESTRICT
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_item_tenant_parent
              ON %I.md_item (tenant_id, parent_item_id, item_urut) $sql$,
        v_schema
    );

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$
            UPDATE %I.fw_modules
            SET description = 'Katalog barang dan jasa bertingkat. Kelompok dapat punya subkategori dan mengikuti jenis pengadaan.',
                updated_at = NOW()
            WHERE module_id = 'master-item'
            $sql$,
            v_schema
        );
    END IF;

    RAISE NOTICE '327: md_item subkategori siap (schema %).', v_schema;
END $$;
