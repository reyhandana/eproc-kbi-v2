-- =============================================================================
-- 425 — Modul berita hanya developer, admin-sistem, tim-pengadaan
--
-- Target PostgreSQL:
--   host / database / schema : DB_* / DB_PG_SCHEMA di apps/api/.env
--   schema proyek ini        : eproc
--
-- Modul `berita` (daftar & kategori): cabut dari semua grup selain pengelola.
-- Modul `berita-entry` / `berita-view`: tetap pengelola penuh; pembaca memakai
--   `inbox` + `berita-view` (tidak diubah di skrip ini kecuali berita-entry
--   ikut dibatasi ke pengelola — sama seperti 332).
--
-- Idempoten. JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/425_berita_rbac_pengelola_only.sql
-- Setelah sukses: login ulang agar boot permission termuat.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_mgr text[] := ARRAY['developer', 'admin-sistem', 'tim-pengadaan'];
    v_removed_mod bigint := 0;
    v_removed_act bigint := 0;
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    -- ── berita: hanya pengelola ─────────────────────────────────────────────
    EXECUTE format(
        $sql$
        WITH d AS (
            DELETE FROM %I.fw_group_has_actions
            WHERE module_id = 'berita'
              AND NOT (group_id = ANY (%L::text[]))
            RETURNING 1
        )
        SELECT COUNT(*)::bigint FROM d
        $sql$,
        v_schema,
        v_mgr
    ) INTO v_removed_act;

    EXECUTE format(
        $sql$
        WITH d AS (
            DELETE FROM %I.fw_group_has_modules
            WHERE module_id = 'berita'
              AND NOT (group_id = ANY (%L::text[]))
            RETURNING 1
        )
        SELECT COUNT(*)::bigint FROM d
        $sql$,
        v_schema,
        v_mgr
    ) INTO v_removed_mod;

    FOREACH v_gid IN ARRAY v_mgr
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'berita', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'berita'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- ── berita-entry: hanya pengelola (form tulis) ───────────────────────────
    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_actions
        WHERE module_id = 'berita-entry'
          AND NOT (group_id = ANY (%L::text[]))
        $sql$,
        v_schema,
        v_mgr
    );

    EXECUTE format(
        $sql$
        DELETE FROM %I.fw_group_has_modules
        WHERE module_id = 'berita-entry'
          AND NOT (group_id = ANY (%L::text[]))
        $sql$,
        v_schema,
        v_mgr
    );

    FOREACH v_gid IN ARRAY v_mgr
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'berita-entry', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);

        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'berita-entry'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE
        '425: berita + berita-entry → developer, admin-sistem, tim-pengadaan | removed berita modules=% actions=% | schema=%',
        v_removed_mod, v_removed_act, v_schema;
END $$;
