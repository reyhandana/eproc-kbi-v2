-- =============================================================================
-- 119 — Integrasi master-alur-sistem ke approval (eprocApproval)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 028 (approval_*), 117 (md_alur*)
--
-- md_alur                       : + alur_nilai_min / alur_nilai_max (rentang nilai dokumen, opsional)
-- approval_instance             : + approval_instance_alur_id (alur yang dipakai, SET NULL)
-- approval_tugas                : + approval_tugas_alur_level_id (langkah alur asal, SET NULL)
--
-- Idempoten: ADD COLUMN IF NOT EXISTS / cek pg_constraint
-- Eksekusi manual user (atau setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/119_alter_approval_alur_link.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_alur oid;
    v_inst oid;
    v_tugas oid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.md_alur', v_schema)) IS NULL
       OR to_regclass(format('%I.approval_instance', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Prasyarat md_alur (117) / approval_instance (028) belum ada di schema %.', v_schema;
    END IF;

    v_alur := to_regclass(format('%I.md_alur', v_schema));
    v_inst := to_regclass(format('%I.approval_instance', v_schema));
    v_tugas := to_regclass(format('%I.approval_tugas', v_schema));

    -- ── md_alur: rentang nilai dokumen ──
    EXECUTE format('ALTER TABLE %I.md_alur ADD COLUMN IF NOT EXISTS alur_nilai_min NUMERIC(18,2) NULL', v_schema);
    EXECUTE format('ALTER TABLE %I.md_alur ADD COLUMN IF NOT EXISTS alur_nilai_max NUMERIC(18,2) NULL', v_schema);

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_md_alur_nilai' AND conrelid = v_alur) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_alur ADD CONSTRAINT ck_md_alur_nilai CHECK (
                (alur_nilai_min IS NULL OR alur_nilai_min >= 0)
                AND (alur_nilai_max IS NULL OR alur_nilai_max >= 0)
                AND (alur_nilai_min IS NULL OR alur_nilai_max IS NULL OR alur_nilai_min < alur_nilai_max)
            )',
            v_schema
        );
    END IF;

    -- ── approval_instance: alur yang dipakai ──
    EXECUTE format('ALTER TABLE %I.approval_instance ADD COLUMN IF NOT EXISTS approval_instance_alur_id UUID NULL', v_schema);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_approval_instance_alur' AND conrelid = v_inst) THEN
        EXECUTE format(
            'ALTER TABLE %I.approval_instance ADD CONSTRAINT fk_approval_instance_alur
             FOREIGN KEY (approval_instance_alur_id) REFERENCES %I.md_alur (alur_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    -- ── approval_tugas: langkah alur asal ──
    EXECUTE format('ALTER TABLE %I.approval_tugas ADD COLUMN IF NOT EXISTS approval_tugas_alur_level_id UUID NULL', v_schema);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_approval_tugas_alur_level' AND conrelid = v_tugas) THEN
        EXECUTE format(
            'ALTER TABLE %I.approval_tugas ADD CONSTRAINT fk_approval_tugas_alur_level
             FOREIGN KEY (approval_tugas_alur_level_id) REFERENCES %I.md_alur_level (alur_level_id) ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    RAISE NOTICE '119: rentang nilai md_alur + tautan approval→alur siap di schema %.', v_schema;
END $$;
