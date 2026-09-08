-- =============================================================================
-- 094 — usulan.organisasi_id + picklist unit di usulan-edit
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 040 (usulan) + 090 (organisasi) + 080 (usulan-edit)
-- unit_id tetap ada sebagai snapshot kode unit
-- Eksekusi manual user — jangan dijalankan oleh agent
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_rel oid;
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.usulan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.usulan tidak ditemukan. Jalankan skrip 040 terlebih dahulu.', v_schema;
    END IF;

    EXECUTE format('ALTER TABLE %I.usulan ADD COLUMN IF NOT EXISTS organisasi_id UUID NULL', v_schema);

    v_rel := to_regclass(format('%I.usulan', v_schema));
    IF to_regclass(format('%I.organisasi', v_schema)) IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM pg_constraint WHERE conname = 'fk_usulan_organisasi' AND conrelid = v_rel
       )
    THEN
        EXECUTE format(
            'ALTER TABLE %I.usulan ADD CONSTRAINT fk_usulan_organisasi
             FOREIGN KEY (organisasi_id) REFERENCES %I.organisasi (organisasi_id)
             ON DELETE SET NULL',
            v_schema, v_schema
        );
    END IF;

    EXECUTE format(
        $sql$ COMMENT ON COLUMN %I.usulan.organisasi_id IS
            'FK unit kerja (organisasi); unit_id menyimpan snapshot kode.' $sql$,
        v_schema
    );

    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_usulan_organisasi ON %I.usulan (organisasi_id)', v_schema);

    IF to_regclass(format('%I.fw_actions', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            VALUES
                ('usulan-edit', 'usulan_organisasi_picklist', 'usulan', 'organisasi_picklist', 'Picklist unit kerja', 0, NOW(), NOW())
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

        FOREACH v_gid IN ARRAY ARRAY[
            'developer', 'unit-pemohon', 'approver', 'keu', 'kepatuhan', 'tim-pengadaan'
        ]
        LOOP
            EXECUTE format(
                $sql$
                INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %L, 'usulan-edit', 'usulan_organisasi_picklist', NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
                $sql$,
                v_schema, v_gid, v_schema, v_gid
            );
        END LOOP;
    END IF;

    RAISE NOTICE 'usulan.organisasi_id + picklist usulan-edit di schema %.', v_schema;
END $$;
