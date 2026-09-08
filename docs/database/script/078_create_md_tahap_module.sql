-- =============================================================================
-- 078 — Junction tahap ↔ fw_modules (md_tahap_module) + picklist RBAC
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
--   • Nilai aktual proyek ini      : eproc (samakan v_schema_default)
--   • Baseline restore boilerplate : itgfw_nodejs
--
-- Prasyarat: 076 (md_tahap) + 077 (modul master-data-tahap)
-- Produces : eproc.md_tahap_module + action picklist_fw_modules
--
-- Relasi N:N — satu tahap banyak modul, satu modul banyak tahap.
-- Kolom: tahap_module_id, tahap_id, module_id (fw_modules.module_id)
-- Idempoten: CREATE IF NOT EXISTS / ON CONFLICT DO NOTHING
-- Eksekusi manual user — jangan dijalankan oleh agent
--   ./script/run-pg-sql.sh docs/database/script/078_create_md_tahap_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
    v_rel oid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Edit v_schema_default atau set_config(''app.schema'', …) sebelum menjalankan skrip.', v_schema;
    END IF;

    IF to_regclass(format('%I.md_tahap', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_tahap tidak ditemukan. Jalankan 076 terlebih dahulu.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format(
        $sql$
        CREATE TABLE IF NOT EXISTS %I.md_tahap_module (
            tahap_module_id UUID NOT NULL DEFAULT gen_random_uuid(),
            tahap_id        UUID NOT NULL,
            module_id       VARCHAR(80) NOT NULL,
            created_by      VARCHAR(50) NULL,
            updated_by      VARCHAR(50) NULL,
            approved_by     VARCHAR(50) NULL,
            created_at      TIMESTAMPTZ NULL DEFAULT now(),
            updated_at      TIMESTAMPTZ NULL DEFAULT now()
        )
        $sql$,
        v_schema
    );

    v_rel := to_regclass(format('%I.md_tahap_module', v_schema));

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pk_md_tahap_module' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_tahap_module ADD CONSTRAINT pk_md_tahap_module PRIMARY KEY (tahap_module_id)',
            v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_tahap_module_tahap' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_tahap_module ADD CONSTRAINT fk_md_tahap_module_tahap
             FOREIGN KEY (tahap_id) REFERENCES %I.md_tahap (tahap_id) ON DELETE CASCADE ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_md_tahap_module_fw_modules' AND conrelid = v_rel
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_tahap_module ADD CONSTRAINT fk_md_tahap_module_fw_modules
             FOREIGN KEY (module_id) REFERENCES %I.fw_modules (module_id) ON DELETE RESTRICT ON UPDATE CASCADE',
            v_schema, v_schema
        );
    END IF;

    FOREACH v_gid IN ARRAY ARRAY['created_by', 'updated_by', 'approved_by']
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'fk_md_tahap_module_' || v_gid AND conrelid = v_rel
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I.md_tahap_module ADD CONSTRAINT %I
                 FOREIGN KEY (%I) REFERENCES %I.fw_users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
                v_schema, 'fk_md_tahap_module_' || v_gid, v_gid, v_schema
            );
        END IF;
    END LOOP;

    EXECUTE format(
        $sql$ CREATE UNIQUE INDEX IF NOT EXISTS uk_md_tahap_module_tahap_module
            ON %I.md_tahap_module (tahap_id, module_id) $sql$,
        v_schema
    );
    EXECUTE format(
        $sql$ CREATE INDEX IF NOT EXISTS idx_md_tahap_module_module
            ON %I.md_tahap_module (module_id) $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$ COMMENT ON TABLE %I.md_tahap_module IS
            'Pemetaan N:N tahap katalog ↔ fw_modules.module_id' $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES (
            'master-data-tahap',
            'picklist_fw_modules',
            'picklist',
            'fw_modules',
            'Picklist modul aplikasi untuk tautan tahap',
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

    FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-master-data', 'admin-sistem']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, 'master-data-tahap', 'picklist_fw_modules', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '078: md_tahap_module + picklist_fw_modules siap di schema %.', v_schema;
END $$;
