-- =============================================================================
-- 058 — kontrak Fase 2: action kontrak_tutup_simple + perbarui deskripsi stub
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- Menambah action kontrak_tutup_simple (pola C simple_spk) dan memperbarui
-- deskripsi action Fase 2 yang sudah diimplementasi di handler.
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING
-- Eksekusi manual user — jangan dijalankan oleh agent tanpa konfirmasi
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('kontrak', 'kontrak_tutup_simple', 'kontrak', 'tutup_simple', 'Tutup kontrak pola SPK sederhana (pola C)', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_actions
        SET
            description = CASE action_id
                WHEN 'kontrak_handoff_legal' THEN 'Handoff kontrak ke Legal (pola A)'
                WHEN 'kontrak_return_legal' THEN 'Kembalikan kontrak dari Legal ke pengadaan'
                WHEN 'kick_off_upsert' THEN 'Buat/ubah jadwal Kick Off + notulen'
                WHEN 'kick_off_list' THEN 'Daftar Kick Off per kontrak'
                ELSE description
            END,
            updated_at = NOW()
        WHERE module_id = 'kontrak'
          AND action_id IN (
              'kontrak_handoff_legal',
              'kontrak_return_legal',
              'kick_off_upsert',
              'kick_off_list'
          )
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, 'kontrak', 'kontrak_tutup_simple', NOW(), NOW()
        FROM (VALUES ('developer'), ('tim-pengadaan')) AS g(group_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups fg WHERE fg.group_id = g.group_id)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema
    );

    RAISE NOTICE 'Action kontrak_tutup_simple terdaftar di schema %.', v_schema;
END $$;
