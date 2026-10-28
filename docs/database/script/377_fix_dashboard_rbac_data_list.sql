-- =============================================================================
-- 377 — Perbaiki RBAC modul beranda `dashboard` (data_list + grant grup)
--
-- Gejala: buka Dashboard → ERR_RBAC_403 / “belum punya hak akses” karena
--   • fw_actions untuk module_id = dashboard kosong (tidak ada data_list)
--   • fw_group_has_actions tidak ada; hanya developer di fw_group_has_modules
--
-- Perbaikan:
--   1) pastikan modul aktif
--   2) insert action data_list
--   3) grant module + action ke SEMUA grup eproc yang ada (beranda dipakai lintas peran)
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: ON CONFLICT DO NOTHING / DO UPDATE
--   ./script/run-pg-sql.sh docs/database/script/377_fix_dashboard_rbac_data_list.sql
-- Setelah sukses: login ulang / refresh boot.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    -- ── Pastikan modul beranda ada & aktif (onmenu tetap 0 — dibuka sebagai first load) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'dashboard',
            'Dashboard',
            'Dashboard',
            'Halaman beranda aplikasi.',
            'Framework/',
            'pi pi-home',
            1,
            0,
            'tabpanel',
            1,
            NULL,
            NOW(),
            NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET
            active = 1,
            updated_at = NOW()
        $sql$,
        v_schema
    );

    -- ── Action wajib data_list ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES (
            'dashboard',
            'data_list',
            'data',
            'list',
            'Akses halaman beranda dashboard',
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

    -- ── Grant modul ke semua grup yang ada ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT g.group_id, 'dashboard', NOW(), NOW()
        FROM %I.fw_groups g
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema, v_schema
    );

    -- ── Grant action data_list ke semua grup yang ada ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, 'dashboard', 'data_list', NOW(), NOW()
        FROM %I.fw_groups g
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema, v_schema
    );
END $$;
