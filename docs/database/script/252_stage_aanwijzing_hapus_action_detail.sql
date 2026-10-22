-- =============================================================================
-- 252 — stage-aanwijzing: hapus action detail yang sudah tidak punya handler
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (default skrip: eproc) — sama dengan search_path koneksi Node.
-- Latar: tampilan detail aanwijzing di modul stage-aanwijzing dihapus; modul kini hanya daftar
--        (data_list, aanwijzing_list). Aksi tulis dilayani kertas kerja (procurement-process),
--        stage-aanwijzing-edit, stage-aanwijzing-process, dan stage-aanwijzing-ba.
-- Perubahan: DELETE hak (fw_group_has_actions, fw_user_has_actions) + fw_actions untuk action yang dihapus.
--
-- Idempoten. DELETE terbatas pada module_id 'stage-aanwijzing' dan 10 action di bawah.
-- Eksekusi hanya setelah konfirmasi (target + skrip):
--   psql -v ON_ERROR_STOP=1 -c "SELECT set_config('app.schema','eproc',false);" -f docs/database/script/252_stage_aanwijzing_hapus_action_detail.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_actions text[] := ARRAY[
        'aanwijzing_get', 'aanwijzing_upsert', 'aanwijzing_batal',
        'aanwijzing_presensi_set', 'aanwijzing_presensi_verifikasi',
        'aanwijzing_tanya_insert', 'aanwijzing_jawab', 'aanwijzing_finalisasi_set',
        'aanwijzing_berkas_upload', 'aanwijzing_berkas_delete'
    ];
BEGIN
    EXECUTE format(
        'DELETE FROM %I.fw_group_has_actions WHERE module_id = %L AND action_id = ANY (%L::text[])',
        v_schema, 'stage-aanwijzing', v_actions
    );
    EXECUTE format(
        'DELETE FROM %I.fw_user_has_actions WHERE module_id = %L AND action_id = ANY (%L::text[])',
        v_schema, 'stage-aanwijzing', v_actions
    );
    EXECUTE format(
        'DELETE FROM %I.fw_actions WHERE module_id = %L AND action_id = ANY (%L::text[])',
        v_schema, 'stage-aanwijzing', v_actions
    );
END $$;
