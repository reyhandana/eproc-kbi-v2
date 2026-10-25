-- =============================================================================
-- 270 — md_item.jenis_pengadaan_id + RBAC picklist di master-item
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 186 (md_item), 030/202 (md_jenis_pengadaan), 188 (modul master-item)
--
-- Perubahan:
--   1) Kolom jenis_pengadaan_id (nullable) + FK ke md_jenis_pengadaan
--   2) Backfill heuristik dari item_kode (jsa-kons* → Jasa Konsultansi,
--      jsa-* → Jasa Lainnya, selainnya → Barang bila ada)
--   3) fw_actions picklist_jenis_pengadaan + grant grup master
--
-- Idempoten. Eksekusi setelah konfirmasi (rule 23):
--   bash ./script/run-pg-sql.sh docs/database/script/270_md_item_jenis_pengadaan.sql
-- Setelah sukses: restart API, login ulang.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel oid;
    v_n int;
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.md_item', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_item tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.md_jenis_pengadaan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_jenis_pengadaan tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ ALTER TABLE %I.md_item ADD COLUMN IF NOT EXISTS jenis_pengadaan_id UUID NULL $sql$,
        v_schema
    );

    v_rel := to_regclass(format('%I.md_item', v_schema));
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_item_jenis_pengadaan' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            $sql$
            ALTER TABLE %I.md_item
              ADD CONSTRAINT fk_md_item_jenis_pengadaan
              FOREIGN KEY (jenis_pengadaan_id)
              REFERENCES %I.md_jenis_pengadaan (jenis_pengadaan_id)
              ON UPDATE CASCADE ON DELETE SET NULL
            $sql$,
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_item_tenant_jenis
              ON %I.md_item (tenant_id, jenis_pengadaan_id) $sql$,
        v_schema
    );

    -- Backfill: konsultansi → Jasa Konsultansi; jsa-* → Jasa Lainnya; else Barang
    EXECUTE format(
        $sql$
        UPDATE %I.md_item i
        SET jenis_pengadaan_id = j.jenis_pengadaan_id,
            updated_at = NOW()
        FROM %I.md_jenis_pengadaan j
        WHERE i.tenant_id = j.tenant_id
          AND i.jenis_pengadaan_id IS NULL
          AND j.jenis_pengadaan_nama = 'Jasa Konsultansi'
          AND i.item_kode ILIKE 'jsa-kons%%'
        $sql$,
        v_schema, v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '270: backfill Jasa Konsultansi: % baris.', v_n;

    EXECUTE format(
        $sql$
        UPDATE %I.md_item i
        SET jenis_pengadaan_id = j.jenis_pengadaan_id,
            updated_at = NOW()
        FROM %I.md_jenis_pengadaan j
        WHERE i.tenant_id = j.tenant_id
          AND i.jenis_pengadaan_id IS NULL
          AND j.jenis_pengadaan_nama = 'Jasa Lainnya'
          AND i.item_kode ILIKE 'jsa-%%'
        $sql$,
        v_schema, v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '270: backfill Jasa Lainnya: % baris.', v_n;

    EXECUTE format(
        $sql$
        UPDATE %I.md_item i
        SET jenis_pengadaan_id = j.jenis_pengadaan_id,
            updated_at = NOW()
        FROM %I.md_jenis_pengadaan j
        WHERE i.tenant_id = j.tenant_id
          AND i.jenis_pengadaan_id IS NULL
          AND j.jenis_pengadaan_nama = 'Barang'
        $sql$,
        v_schema, v_schema
    );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RAISE NOTICE '270: backfill Barang (sisa): % baris.', v_n;

    -- RBAC picklist jenis pengadaan di modul master-item
    IF to_regclass(format('%I.fw_actions', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            SELECT 'master-item', 'picklist_jenis_pengadaan', 'picklist', 'jenis_pengadaan',
                   'Picklist jenis pengadaan untuk form item', 0, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = 'master-item')
            ON CONFLICT (module_id, action_id) DO UPDATE
            SET
                "option" = EXCLUDED."option",
                action = EXCLUDED.action,
                description = EXCLUDED.description,
                updated_at = NOW()
            $sql$,
            v_schema, v_schema
        );

        FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-master-data', 'admin-sistem']
        LOOP
            EXECUTE format(
                $sql$
                INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %L, 'master-item', 'picklist_jenis_pengadaan', NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                  AND NOT EXISTS (
                      SELECT 1 FROM %I.fw_group_has_actions
                      WHERE group_id = %L AND module_id = 'master-item' AND action_id = 'picklist_jenis_pengadaan'
                  )
                $sql$,
                v_schema, v_gid, v_schema, v_gid, v_schema, v_gid
            );
        END LOOP;
    END IF;

    RAISE NOTICE '270: md_item.jenis_pengadaan_id siap (schema %).', v_schema;
END $$;
