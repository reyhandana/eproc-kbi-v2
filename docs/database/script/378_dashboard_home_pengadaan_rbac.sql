-- =============================================================================
-- 378 — RBAC beranda tim pengadaan (modul `dashboard`) + first-load grup
--
-- Konteks: skrip 377 memberi grant `dashboard` ke semua grup. Setelah beranda
--   diganti menjadi pekerjaan PIC pengadaan, akses dibatasi ke developer +
--   tim-pengadaan; grup lain diarahkan ke first_load persona masing-masing.
--
-- Perubahan:
--   1) Metadata modul dashboard (deskripsi, aktif, onmenu=0, onview tab-no-close)
--   2) Action data_list + stats_summary
--   3) Cabut grant modul/action dashboard selain developer & tim-pengadaan
--   4) Grant modul + kedua action ke developer & tim-pengadaan
--   5) first_load_module: tim-pengadaan → dashboard (selalu); grup lain hanya bila kosong
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Idempoten: ON CONFLICT DO UPDATE / DO NOTHING; first-load grup lain tidak menimpa nilai terisi.
-- Eksekusi manual setelah konfirmasi user (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/378_dashboard_home_pengadaan_rbac.sql
-- Setelah sukses: login ulang agar boot RBAC + first_load terbarui.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.fw_modules', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.fw_modules tidak ditemukan.', v_schema;
    END IF;

    -- ── Modul beranda tim pengadaan (onview selaras vendor-dashboard / skrip 297) ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_modules
        SET
            description = 'Beranda pekerjaan tim pengadaan.',
            active = 1,
            onmenu = 0,
            onview = 'tab-no-close',
            updated_at = NOW()
        WHERE module_id = 'dashboard'
        $sql$,
        v_schema
    );

    -- ── Action baca beranda (payload identik data_list / stats_summary) ──
    EXECUTE format(
        $sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            (
                'dashboard',
                'data_list',
                'data',
                'list',
                'Akses beranda pekerjaan tim pengadaan',
                0,
                NOW(),
                NOW()
            ),
            (
                'dashboard',
                'stats_summary',
                'stats',
                'summary',
                'Ringkasan beranda pekerjaan tim pengadaan (own-data PIC)',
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

    -- ── Cabut grant 377 untuk grup selain developer & tim-pengadaan ──
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE module_id = 'dashboard'
          AND group_id NOT IN ('developer', 'tim-pengadaan')
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE module_id = 'dashboard'
          AND group_id NOT IN ('developer', 'tim-pengadaan')
        $sql$,
        v_schema
    );

    -- ── Grant modul + action ke developer & tim-pengadaan ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %L, 'dashboard', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_gid
        );

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %L, a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = 'dashboard'
              AND a.action_id IN ('data_list', 'stats_summary')
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_gid, v_schema, v_schema, v_gid
        );
    END LOOP;

    -- ── First-load: tim-pengadaan selalu beranda dashboard ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'dashboard'),
            updated_at = NOW()
        WHERE group_id = 'tim-pengadaan'
        $sql$,
        v_schema
    );

    -- ── First-load persona hanya bila meta.first_load_module masih kosong ──
    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'dashboard-permintaan'),
            updated_at = NOW()
        WHERE group_id = 'unit-pemohon'
          AND (meta IS NULL OR NULLIF(trim(meta->>'first_load_module'), '') IS NULL)
        $sql$,
        v_schema
    );

    EXECUTE format(
        $sql$
        UPDATE %I.fw_groups
        SET
            meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('first_load_module', 'inbox'),
            updated_at = NOW()
        WHERE group_id IN ('keu', 'kepatuhan', 'legal', 'penilai-vendor', 'admin-sistem')
          AND (meta IS NULL OR NULLIF(trim(meta->>'first_load_module'), '') IS NULL)
        $sql$,
        v_schema
    );
END $$;
