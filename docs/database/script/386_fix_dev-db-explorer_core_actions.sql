-- =============================================================================
-- 386 — Perbaiki action inti modul `dev-db-explorer` + grant developer
--
-- Gejala: user di grup developer (mis. said) buka DB Explorer → tidak bisa
--   pakai modul karena can('data_list') / query_execute / schema_list false.
--
-- Penyebab di DB lokal (schema eproc):
--   • fw_actions hanya berisi 5 action backup/impor (dari skrip 011)
--   • Action inti (data_list, query_execute, schema_*, rbac_*) belum terdaftar
--   • fw_group_has_actions developer ikut hanya 5 action itu
--
-- Perbaikan:
--   1) insert/update action inti + banding schema/RBAC
--   2) pastikan fw_group_has_modules developer
--   3) grant SEMUA action modul ke developer
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING
--   ./script/run-pg-sql.sh docs/database/script/386_fix_dev-db-explorer_core_actions.sql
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

    -- ── Pastikan modul ada & aktif ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, meta, created_at, updated_at
        )
        VALUES (
            'dev-db-explorer',
            'DevDbExplorer',
            'DB Explorer',
            'Jelajah schema dan jalankan SQL baca-saja (SELECT, SHOW, …)',
            '878;Developer;pi pi-th-large|#df0c41/',
            'fa fa-table',
            1,
            1,
            'tabpanel',
            34,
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

    -- ── Action inti + schema compare + RBAC compare ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (
            module_id, action_id, "option", action, description, log, created_at, updated_at
        )
        VALUES
            (
                'dev-db-explorer',
                'data_list',
                'data',
                'list',
                'Akses modul DB Explorer',
                0,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'query_execute',
                'query',
                'execute',
                'Jalankan query SQL (baca-saja)',
                1,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'schema_list',
                'schema',
                'list',
                'Daftar tabel/view/function/procedure',
                0,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'schema_compare',
                'schema',
                'compare',
                'Bandingkan struktur schema lokal vs server (pg_dump / snapshot)',
                1,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'schema_snapshot',
                'schema',
                'snapshot',
                'Ekspor snapshot struktur schema (peer compare)',
                1,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'schema_pg_dump',
                'schema',
                'pg_dump',
                'Ekspor DDL structure-only pg_dump (peer compare)',
                1,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'schema_sync_sql',
                'schema',
                'sync_sql',
                'Generate SQL sinkronisasi per objek hasil bandingkan schema',
                1,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'schema_ddl',
                'schema',
                'ddl',
                'Generate DDL CREATE TABLE untuk objek schema (read-only introspection)',
                1,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'rbac_snapshot',
                'rbac',
                'snapshot',
                'Ekspor snapshot konten fw_modules / fw_actions / fw_groups (peer compare)',
                1,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'rbac_compare',
                'rbac',
                'compare',
                'Bandingkan konten data RBAC lokal vs server',
                1,
                NOW(),
                NOW()
            ),
            (
                'dev-db-explorer',
                'rbac_sync_sql',
                'rbac',
                'sync_sql',
                'Generate SQL sinkronisasi konten RBAC dari hasil banding',
                1,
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

    -- ── fw_group_has_modules (developer) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'developer', 'dev-db-explorer', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema
    );

    -- ── fw_group_has_actions (developer — semua action modul) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
        FROM %I.fw_actions a
        WHERE a.module_id = 'dev-db-explorer'
          AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$,
        v_schema,
        v_schema,
        v_schema
    );

    RAISE NOTICE 'Action inti + grant developer untuk dev-db-explorer siap di schema %.', v_schema;
END $$;
