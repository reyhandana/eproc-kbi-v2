-- =============================================================================
-- 249 — E-Aanwijzing: kehadiran online peserta (heartbeat)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc) — sama dengan search_path koneksi Node.
-- Prasyarat: 238 (modul stage-aanwijzing-process), 247, 248
-- Perubahan:
--   • Action stage-aanwijzing-process: presence_ping (heartbeat "sedang membuka ruang")
--   • Hak: developer + semua grup yang sudah punya proses_get di modul ini (panitia & penyedia)
-- Tidak ada perubahan tabel (status online disimpan in-memory di proses API).
--
-- Idempoten. Jalankan dengan role pemilik tabel setelah konfirmasi:
--   psql -v ON_ERROR_STOP=1 -c "SELECT set_config('app.schema','eproc',false);" -f docs/database/script/249_aanwijzing_presence_ping.sql
-- Setelah sukses: restart API / login ulang bila RBAC belum terbaca.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mid text := 'stage-aanwijzing-process';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES (%2$L, 'presence_ping', 'presence', 'ping', 'Heartbeat kehadiran online di ruang E-Aanwijzing', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema, v_mid);

    -- Grup yang sudah boleh membuka ruang (proses_get) + developer (wajib).
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, %2$L, 'presence_ping', NOW(), NOW()
        FROM (
            SELECT group_id FROM %1$I.fw_group_has_actions
            WHERE module_id = %2$L AND action_id = 'proses_get'
            UNION
            SELECT group_id FROM %1$I.fw_groups WHERE group_id = 'developer'
        ) g
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups x WHERE x.group_id = g.group_id)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema, v_mid);

    RAISE NOTICE '249: presence_ping E-Aanwijzing siap (schema %).', v_schema;
END $$;
