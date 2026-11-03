-- =============================================================================
-- 484 — paket_apply: URL draft PDF pakta + scan tandatangan basah; aksi generate/unggah
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Idempoten. Eksekusi (setelah konfirmasi user):
--   ./script/run-pg-sql.sh docs/database/script/484_paket_apply_pakta_dokumen.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mod text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    IF to_regclass(format('%I.paket_apply', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'ALTER TABLE %I.paket_apply ADD COLUMN IF NOT EXISTS paket_apply_pakta_draft_url text NULL',
            v_schema
        );
        EXECUTE format(
            'ALTER TABLE %I.paket_apply ADD COLUMN IF NOT EXISTS paket_apply_pakta_url text NULL',
            v_schema
        );
    END IF;

    FOREACH v_mod IN ARRAY ARRAY['paket-pekerjaan', 'paket-pekerjaan-edit']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            VALUES
                (%L, 'apply_pakta_pdf', 'apply', 'pakta_pdf', 'Generate PDF pakta integritas Apply', 0, NOW(), NOW()),
                (%L, 'apply_pakta_basah_upload', 'apply', 'pakta_basah_upload', 'Unggah pakta integritas tandatangan basah', 1, NOW(), NOW())
            ON CONFLICT (module_id, action_id) DO UPDATE
            SET "option" = EXCLUDED."option", action = EXCLUDED.action,
                description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
        $sql$, v_schema, v_mod, v_mod);

        FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
        LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %2$L, %3$L, a.action_id, NOW(), NOW()
                FROM %1$I.fw_actions a
                WHERE a.module_id = %3$L
                  AND a.action_id IN ('apply_pakta_pdf', 'apply_pakta_basah_upload')
                  AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, v_mod);
        END LOOP;
    END LOOP;

    RAISE NOTICE '484: kolom pakta URL + aksi apply.pakta_pdf / apply.pakta_basah_upload (schema %).', v_schema;
END $$;
