-- =============================================================================
-- 227 — Beri akses baca procurement-paket-view ke grup yang sudah punya modul `paket`
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Alasan: detail di modul `paket` (Semua Pengadaan) kini dibuka di tab
-- `procurement-paket-view`. Grup `legal` dan `pemeriksa-bast` punya `paket`
-- tetapi belum punya `procurement-paket-view` → akan ditolak saat klik detail.
-- Hanya aksi baca (`data_list`, `proc_req_get`) yang diberikan.
--
-- Idempoten: INSERT ... ON CONFLICT DO NOTHING; aman bila grup belum ada.
--
-- Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/227_grant_procurement-paket-view_read_ke_grup_paket.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_group text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    FOREACH v_group IN ARRAY ARRAY['legal', 'pemeriksa-bast'] LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'procurement-paket-view', now(), now()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_group);

        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, now(), now()
              FROM %1$I.fw_actions a
             WHERE a.module_id = 'procurement-paket-view'
               AND a.action_id IN ('data_list', 'proc_req_get')
               AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_group);
    END LOOP;

    RAISE NOTICE '227: akses baca procurement-paket-view diberikan ke legal, pemeriksa-bast (schema %).', v_schema;
END $$;
