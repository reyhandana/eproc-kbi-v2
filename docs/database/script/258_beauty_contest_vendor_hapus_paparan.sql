-- =============================================================================
-- 258 — Beauty Contest: penyedia boleh menghapus bahan paparannya sendiri (E-Beauty Contest)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc) — sama dengan search_path koneksi Node.
-- Prasyarat: 171 / 257 (aksi beauty_contest_berkas_delete di stage-beauty-contest)
-- Perubahan: grup `vendor` mendapat aksi beauty_contest_berkas_delete pada stage-beauty-contest.
--   Server membatasi: hanya berkas jenis `paparan` milik sesinya sendiri, metode E-Beauty Contest, sesi masih aktif.
--
-- Idempoten. Eksekusi setelah konfirmasi (target + skrip):
--   bash ./script/run-pg-sql.sh docs/database/script/258_beauty_contest_vendor_hapus_paparan.sql
-- Setelah sukses: penyedia login ulang agar hak baru terbaca.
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

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'stage-beauty-contest'
          AND a.action_id = 'beauty_contest_berkas_delete'
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '258: vendor dapat menghapus bahan paparan sendiri (schema %).', v_schema;
END $$;
