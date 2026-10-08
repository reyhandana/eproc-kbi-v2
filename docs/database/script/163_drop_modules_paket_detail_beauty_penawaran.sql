-- =============================================================================
-- 163 — Hapus modul lama: paket-detail, beauty-contest, penawaran-harga
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 162 sudah dijalankan dan kode baru (tahap di modul paket) sudah ter-deploy.
-- DESTRUKTIF: menghapus baris fw_modules (+ fw_actions, fw_group_has_*, fw_user_has_* lewat
--   ON DELETE CASCADE) untuk tiga modul di atas. Tabel domain (aanwijzing, beauty_contest_sesi,
--   penawaran_*, dst.) TIDAK disentuh.
-- Eksekusi hanya setelah konfirmasi eksplisit user (rule 23, butuh konfirmasi terpisah).
--   ./script/run-pg-sql.sh docs/database/script/163_drop_modules_paket_detail_beauty_penawaran.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_stage_ok int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Pengaman: hak pengganti (162) harus sudah ada sebelum modul lama dihapus.
    EXECUTE format(
        'SELECT COUNT(*)::int FROM %I.fw_actions WHERE module_id = %L AND action_id = %L',
        v_schema, 'paket', 'stage_po_spk_submit'
    ) INTO v_stage_ok;
    IF v_stage_ok = 0 THEN
        RAISE EXCEPTION 'Jalankan 162 terlebih dahulu (aksi stage_* modul paket belum terdaftar).';
    END IF;

    EXECUTE format(
        'DELETE FROM %I.fw_modules WHERE module_id IN (%L, %L, %L)',
        v_schema, 'paket-detail', 'beauty-contest', 'penawaran-harga'
    );

    RAISE NOTICE '163: modul paket-detail, beauty-contest, penawaran-harga dihapus (schema %).', v_schema;
END $$;
