-- =============================================================================
-- 212 — Registrasi modul paket scoped per metode
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
--   paket-tender            → Tender           (md_metode.metode_kode = tender)
--   paket-tender-terbatas   → Tender Terbatas  (tender-terbatas)
--   paket-penunjukan        → Penunjukan Langsung (penunjukan-langsung)
--
-- Menu: section Procurement, sort_order tepat di bawah `paket` (Semua Pengadaan).
-- Idempoten. Eksekusi setelah konfirmasi:
--   ./script/run-pg-sql.sh docs/database/script/212_insert_paket_scoped_metode_modules.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_menu text;
    v_gid text;
    r record;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Samakan path menu dengan modul paket (Semua Pengadaan).
    EXECUTE format(
        'SELECT menu FROM %I.fw_modules WHERE module_id = %L',
        v_schema, 'paket'
    ) INTO v_menu;
    IF v_menu IS NULL OR btrim(v_menu) = '' THEN
        v_menu := '011;Procurement;ti ti-building/';
    END IF;

    -- ── fw_modules ──
    FOR r IN
        SELECT * FROM (VALUES
            ('paket-tender', 'PaketTender', 'Tender',
             'Daftar paket pengadaan dengan metode Tender.',
             'ti ti-hammer', 15),
            ('paket-tender-terbatas', 'PaketTenderTerbatas', 'Tender Terbatas',
             'Daftar paket pengadaan dengan metode Tender Terbatas.',
             'ti ti-users', 16),
            ('paket-penunjukan', 'PaketPenunjukan', 'Penunjukan Langsung',
             'Daftar paket pengadaan dengan metode Penunjukan Langsung.',
             'ti ti-certificate', 17)
        ) AS t(module_id, module, name, description, icon, sort_order)
    LOOP
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_modules (
                module_id, module, name, description, menu, icon,
                active, onmenu, onview, sort_order, meta, created_at, updated_at
            ) VALUES (
                %L, %L, %L, %L, %L, %L,
                1, 1, 'tabpanel', %s, NULL, NOW(), NOW()
            )
            ON CONFLICT (module_id) DO UPDATE SET
                module = EXCLUDED.module,
                name = EXCLUDED.name,
                description = EXCLUDED.description,
                menu = EXCLUDED.menu,
                icon = EXCLUDED.icon,
                active = 1,
                onmenu = 1,
                onview = EXCLUDED.onview,
                sort_order = EXCLUDED.sort_order,
                updated_at = NOW()
            $sql$,
            v_schema,
            r.module_id, r.module, r.name, r.description, v_menu, r.icon, r.sort_order
        );

        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            VALUES
                (%L, 'data_list', 'data', 'list', 'Buka modul', 0, NOW(), NOW()),
                (%L, 'paket_list', 'paket', 'list', 'Daftar paket (filter metode tetap)', 0, NOW(), NOW())
            ON CONFLICT (module_id, action_id) DO NOTHING
            $sql$,
            v_schema, r.module_id, r.module_id
        );

        FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'executive', 'pemeriksa-bast']
        LOOP
            EXECUTE format(
                $sql$
                INSERT INTO %I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
                SELECT %L, %L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = %L)
                ON CONFLICT (group_id, module_id) DO NOTHING
                $sql$,
                v_schema, v_gid, r.module_id, v_schema, v_gid
            );
        END LOOP;

        -- developer: semua action
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT 'developer', a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = %L
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'developer')
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_schema, r.module_id, v_schema
        );

        -- tim-pengadaan: penuh list
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT 'tim-pengadaan', a.module_id, a.action_id, NOW(), NOW()
            FROM %I.fw_actions a
            WHERE a.module_id = %L
              AND EXISTS (SELECT 1 FROM %I.fw_groups WHERE group_id = 'tim-pengadaan')
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, v_schema, r.module_id, v_schema
        );

        -- executive + pemeriksa-bast: baca
        EXECUTE format(
            $sql$
            INSERT INTO %I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT v.group_id, %L, v.action_id, NOW(), NOW()
            FROM (VALUES
                ('executive', 'data_list'),
                ('executive', 'paket_list'),
                ('pemeriksa-bast', 'data_list'),
                ('pemeriksa-bast', 'paket_list')
            ) AS v(group_id, action_id)
            WHERE EXISTS (SELECT 1 FROM %I.fw_groups g WHERE g.group_id = v.group_id)
              AND EXISTS (
                  SELECT 1 FROM %I.fw_actions a
                  WHERE a.module_id = %L AND a.action_id = v.action_id
              )
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$,
            v_schema, r.module_id, v_schema, v_schema, r.module_id
        );
    END LOOP;

    RAISE NOTICE '212: paket-tender / paket-tender-terbatas / paket-penunjukan terdaftar (sort 15–17).';
END $$;
