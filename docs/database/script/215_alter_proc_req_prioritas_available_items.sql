-- =============================================================================
-- 215 — Kolom prioritas paket (proc_req) + action katalog item PR tersedia
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 138 (tabel proc_req*), 139 (modul procurement-request-edit)
--
-- Idempoten: ADD COLUMN IF NOT EXISTS; INSERT … ON CONFLICT
-- Eksekusi manual / setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/215_alter_proc_req_prioritas_available_items.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.proc_req', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.proc_req belum ada (jalankan 138).', v_schema;
    END IF;

    -- ── Kolom prioritas (Rendah / Sedang / Tinggi) ──
    EXECUTE format(
        $sql$ ALTER TABLE %I.proc_req
              ADD COLUMN IF NOT EXISTS proc_req_prioritas varchar(16) $sql$,
        v_schema
    );

    BEGIN
        EXECUTE format(
            $sql$ ALTER TABLE %I.proc_req
                  ADD CONSTRAINT chk_proc_req_prioritas
                  CHECK (
                      proc_req_prioritas IS NULL
                      OR proc_req_prioritas IN ('Rendah', 'Sedang', 'Tinggi')
                  ) $sql$,
            v_schema
        );
    EXCEPTION
        WHEN duplicate_object THEN NULL;
    END;

    -- ── Action katalog item PR untuk wizard Buat Paket ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions
            (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('procurement-request-edit', 'proc_req_available_items', 'proc_req', 'available_items',
             'Katalog item PR disetujui yang masih punya sisa kuantitas', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    -- ── RBAC: developer + grup kelola ProcReq ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'admin-sistem']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at)
            SELECT g.group_id, 'procurement-request-edit', 'proc_req_available_items', NOW()
              FROM %I.fw_groups g
             WHERE g.group_id = %L
               AND EXISTS (
                   SELECT 1 FROM %I.fw_actions a
                    WHERE a.module_id = 'procurement-request-edit'
                      AND a.action_id = 'proc_req_available_items'
               )
            ON CONFLICT DO NOTHING
        $sql$, v_schema, v_schema, v_gid, v_schema);
    END LOOP;
END $$;
