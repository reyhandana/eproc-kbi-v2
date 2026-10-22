-- =============================================================================
-- 244 — Aksi skip / unskip / sisip / katalog tahap di procurement-process
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 228 (modul), 232 (tahap_buka / tahap_tutup)
-- Aksi baru: tahap_skip, tahap_unskip, tahap_sisip, tahap_katalog
-- Grant: developer + tim-pengadaan (sama pola buka/tutup)
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/244_add_procurement-process_tahap_skip_sisip_actions.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'procurement-process';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('procurement-process', 'tahap_skip', 'tahap', 'skip', 'Lewati tahap (pending → skipped)', 1, NOW(), NOW()),
            ('procurement-process', 'tahap_unskip', 'tahap', 'unskip', 'Batalkan lewati tahap (skipped → pending)', 1, NOW(), NOW()),
            ('procurement-process', 'tahap_sisip', 'tahap', 'sisip', 'Sisipkan tahap dari katalog md_tahap', 1, NOW(), NOW()),
            ('procurement-process', 'tahap_katalog', 'tahap', 'katalog', 'Picklist katalog tahap untuk sisip', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND a.action_id IN ('tahap_skip', 'tahap_unskip', 'tahap_sisip', 'tahap_katalog')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;
END $$;
