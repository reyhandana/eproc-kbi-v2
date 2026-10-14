-- =============================================================================
-- 179 — Rincian harga oleh penyedia: aksi impor Excel/CSV dan template (modul pemasukan-penawaran)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 173 (modul pemasukan-penawaran), tabel penawaran_rincian
-- Perubahan:
--   fw_actions / hak  penawaran_rincian_import, penawaran_rincian_template
--                     → vendor (pemakai aksi) + developer (wajib untuk setiap action modul); tim-pengadaan tidak diberi
-- Tidak ada tabel baru. Idempoten.
-- Eksekusi manual / setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/179_pemasukan_penawaran_rincian_penyedia.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_cnt int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    EXECUTE format('SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L', v_schema, 'pemasukan-penawaran') INTO v_cnt;
    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Modul pemasukan-penawaran belum terdaftar. Jalankan skrip 173 terlebih dahulu.';
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('pemasukan-penawaran', 'penawaran_rincian_import', 'penawaran', 'rincian_import', 'Impor rincian harga dari Excel/CSV (penyedia)', 0, NOW(), NOW()),
            ('pemasukan-penawaran', 'penawaran_rincian_template', 'penawaran', 'rincian_template', 'Unduh template rincian harga (penyedia)', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a CROSS JOIN %1$I.fw_groups g
        WHERE a.module_id = 'pemasukan-penawaran'
          AND a.action_id IN ('penawaran_rincian_import', 'penawaran_rincian_template')
          AND g.group_id = 'developer'
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'pemasukan-penawaran'
          AND a.action_id IN ('penawaran_rincian_import', 'penawaran_rincian_template')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '179: aksi rincian harga penyedia terdaftar (schema %).', v_schema;
END $$;
