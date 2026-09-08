-- =============================================================================
-- 084 — usulan.metode_id nullable (usulan unit) + picklist metode di paket
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--
-- Prasyarat: 040 (usulan), 043 (paket)
-- Idempoten: ALTER DROP NOT NULL / ON CONFLICT DO NOTHING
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

    IF to_regclass(format('%I.usulan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.usulan tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        'ALTER TABLE %I.usulan ALTER COLUMN metode_id DROP NOT NULL',
        v_schema
    );

    IF to_regclass(format('%I.fw_actions', v_schema)) IS NULL THEN
        RAISE NOTICE 'fw_actions tidak ada — skip picklist paket.';
    ELSE
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES (
            'paket',
            'paket_metode_picklist',
            'paket',
            'metode_picklist',
            'Picklist metode pengadaan saat membentuk paket',
            0,
            NOW(),
            NOW()
        )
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
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'paket'
          AND a.action_id = 'paket_metode_picklist'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'tim-pengadaan', 'paket', 'paket_metode_picklist', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
          AND EXISTS (
              SELECT 1 FROM %I.fw_actions a
              WHERE a.module_id = 'paket' AND a.action_id = 'paket_metode_picklist'
          )
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema, v_schema
    );
    END IF;

    RAISE NOTICE 'usulan.metode_id nullable + paket_metode_picklist siap di schema %.', v_schema;
END $$;
