-- =============================================================================
-- 436 — Beranda Pengadaan (`dashboard`) hanya tim-pengadaan (+ developer)
--
-- Konteks: setelah 378, grant `dashboard` kembali ke grup lain lewat
--   403 (executive), 415 (approver), 419 (approver-pengadaan, saat masih
--   section Dashboard). Menu kini di BERANDA; beranda PIC hanya untuk
--   otoritas tim pengadaan.
--
-- Perubahan:
--   1) Cabut grant modul/action `dashboard` selain developer & tim-pengadaan
--   2) Pastikan developer + tim-pengadaan punya modul + semua action
--
-- Tidak mengubah first_load (tim-pengadaan tetap `dashboard`).
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: DELETE tanpa baris = no-op; INSERT ON CONFLICT DO NOTHING.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit terpisah.
-- Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/436_dashboard_rbac_tim-pengadaan_only.sql
-- Setelah sukses: login ulang agar menu boot terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
    v_act_del int := 0;
    v_mod_del int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    -- ── Cabut grant sisa 403 / 415 / 419 ──
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE module_id = 'dashboard'
          AND group_id NOT IN ('developer', 'tim-pengadaan')
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_act_del = ROW_COUNT;

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE module_id = 'dashboard'
          AND group_id NOT IN ('developer', 'tim-pengadaan')
        $sql$,
        v_schema
    );
    GET DIAGNOSTICS v_mod_del = ROW_COUNT;

    -- ── Pastikan developer + tim-pengadaan tetap punya modul + semua action ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'dashboard', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
              AND EXISTS (SELECT 1 FROM %I.fw_modules WHERE module_id = 'dashboard')
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid, v_schema
        );

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'dashboard'
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    RAISE NOTICE '436: dashboard — cabut action %, modul % (selain developer/tim-pengadaan); schema %.',
        v_act_del, v_mod_del, v_schema;
END $$;
