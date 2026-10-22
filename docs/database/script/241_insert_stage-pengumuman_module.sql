-- =============================================================================
-- 241 — Registrasi modul stage-pengumuman (daftar tahap Pengumuman)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: paket_tahap, paket_pengumuman (164), md_tahap, md_tahap_module (078)
-- Menu     : 011;Procurement Stage;ti ti-route/ (onmenu=1)
-- Grup     : developer + tim-pengadaan (penuh)
-- Aksi     : data_list, pengumuman_list
-- Tautan   : md_tahap_module tahap_kode=pengumuman → stage-pengumuman
--
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/241_insert_stage-pengumuman_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text := 'stage-pengumuman';
    v_menu text := '011;Procurement Stage;ti ti-route/';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Samakan menu dengan modul stage lain bila sudah ada di DB
    EXECUTE format(
        $sql$
        SELECT menu FROM %I.fw_modules
        WHERE menu LIKE '%%Procurement Stage%%'
        ORDER BY CASE WHEN menu LIKE '011;%%' THEN 0 ELSE 1 END
        LIMIT 1
        $sql$,
        v_schema
    ) INTO v_menu;
    v_menu := COALESCE(NULLIF(trim(v_menu), ''), '011;Procurement Stage;ti ti-route/');

    EXECUTE format($sql$
        INSERT INTO %I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        VALUES (
            'stage-pengumuman',
            'StagePengumuman',
            'Pengumuman',
            'Daftar pengadaan pada tahap Pengumuman — status tahap dan status tayang pengumuman.',
            %L,
            'pi pi-megaphone',
            1, 1, 'tabpanel', 10,
            md5(random()::text || clock_timestamp()::text),
            NOW(), NOW()
        )
        ON CONFLICT (module_id) DO UPDATE
        SET
            module = EXCLUDED.module,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            menu = EXCLUDED.menu,
            icon = EXCLUDED.icon,
            active = EXCLUDED.active,
            onmenu = EXCLUDED.onmenu,
            onview = EXCLUDED.onview,
            sort_order = EXCLUDED.sort_order,
            updated_at = NOW()
    $sql$, v_schema, v_menu);

    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('stage-pengumuman', 'data_list', 'data', 'list', 'Buka daftar Pengumuman', 0, NOW(), NOW()),
            ('stage-pengumuman', 'pengumuman_list', 'pengumuman', 'list', 'Daftar paket dengan tahap pengumuman', 0, NOW(), NOW())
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
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, %3$L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %3$L
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid, v_mid);
    END LOOP;

    -- Tautan tahap ↔ modul daftar
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            INSERT INTO %1$I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
            SELECT t.tahap_id, 'stage-pengumuman', NOW(), NOW()
            FROM %1$I.md_tahap t
            WHERE LOWER(COALESCE(t.tahap_kode, '')) = 'pengumuman'
              AND NOT EXISTS (
                  SELECT 1 FROM %1$I.md_tahap_module x
                  WHERE x.tahap_id = t.tahap_id AND x.module_id = 'stage-pengumuman'
              )
        $sql$, v_schema);
    END IF;

    RAISE NOTICE '241: stage-pengumuman terdaftar (schema %, menu %).', v_schema, v_menu;
END $$;
