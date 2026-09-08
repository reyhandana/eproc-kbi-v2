-- =============================================================================
-- 086 — Action baru modul rencana (paket RUP)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- Action: rencana_delete, rencana_jenis_picklist, rencana_metode_picklist
-- Perbarui deskripsi rencana_list/get/insert/update/submit
--
-- Prasyarat: 037 (modul rencana)
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING
-- Eksekusi manual user — jangan dijalankan oleh agent tanpa konfirmasi target + skrip
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_actions', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_actions tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('rencana', 'rencana_delete', 'rencana', 'delete', 'Hapus paket rencana draf', 1, NOW(), NOW()),
            ('rencana', 'rencana_jenis_picklist', 'rencana', 'jenis_picklist', 'Picklist jenis pengadaan', 0, NOW(), NOW()),
            ('rencana', 'rencana_metode_picklist', 'rencana', 'metode_picklist', 'Picklist metode pengadaan', 0, NOW(), NOW())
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
        SET description = v.d, updated_at = NOW()
        FROM (
            VALUES
                ('rencana_list', 'Daftar paket rencana (filter tahun)'),
                ('rencana_get', 'Detail satu paket rencana'),
                ('rencana_insert', 'Buat paket rencana draf'),
                ('rencana_update', 'Ubah paket rencana (bukan final)'),
                ('rencana_submit', 'Kirim paket draf menjadi dikirim')
        ) AS v(action_id, d)
        WHERE fw_actions.module_id = 'rencana'
          AND fw_actions.action_id = v.action_id
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET
            description = 'Susun paket RUP/RKAT/RKAP: form paket, pagu/saldo, kirim tanpa approval.',
            updated_at = NOW()
        WHERE module_id = 'rencana'
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'rencana'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT v.group_id, 'rencana', v.action_id, NOW(), NOW()
        FROM (
            VALUES
                ('unit-pemohon', 'rencana_delete'),
                ('unit-pemohon', 'rencana_jenis_picklist'),
                ('unit-pemohon', 'rencana_metode_picklist'),
                ('approver', 'rencana_jenis_picklist'),
                ('approver', 'rencana_metode_picklist')
        ) AS v(group_id, action_id)
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups g WHERE g.group_id = v.group_id)
          AND EXISTS (
              SELECT 1 FROM %I.fw_actions a
              WHERE a.module_id = 'rencana' AND a.action_id = v.action_id
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    RAISE NOTICE 'Action paket RUP modul rencana terdaftar di schema %.', v_schema;
END $$;
