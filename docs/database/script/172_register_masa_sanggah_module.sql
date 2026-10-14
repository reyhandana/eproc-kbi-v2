-- =============================================================================
-- 172 — Modul masa-sanggah (daftar masa sanggah per paket + catat/ajukan sanggah, dokumen, keputusan)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: tabel sanggah / sanggah_dokumen (160), md_tahap, md_tahap_module (078), modul tender terdaftar
-- Perubahan:
--   fw_modules        modul masa-sanggah (menu mengikuti tender, onmenu=1, tepat setelah tender)
--   fw_actions / hak  data_list, masa_sanggah_list|get|detail|catat|ajukan|dokumen_upload|dokumen_delete|putuskan
--                     → developer + tim-pengadaan: semua aksi kecuali `ajukan` (khusus penyedia)
--                     → vendor (own-data): data_list, list, get, ajukan, dokumen_upload, dokumen_delete
--   md_tahap_module   tautan tahap `masa_sanggah` ↔ modul masa-sanggah
-- Tidak ada tabel baru. Idempoten.
-- Eksekusi manual / setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/172_register_masa_sanggah_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
    v_cnt int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.sanggah_dokumen', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.sanggah_dokumen tidak ditemukan. Jalankan skrip 160 terlebih dahulu.', v_schema;
    END IF;
    EXECUTE format('SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L', v_schema, 'tender') INTO v_cnt;
    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Modul tender belum terdaftar (dipakai sebagai acuan menu).';
    END IF;

    -- ── Modul: menu mengikuti tender ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'masa-sanggah', 'MasaSanggah', 'Masa Sanggah',
               'Catat atau ajukan sanggah atas hasil pengadaan, kelola dokumen pendukung, dan putuskan sanggah.',
               m.menu, 'pi pi-megaphone', 1, 1, COALESCE(m.onview, 'tabpanel'), COALESCE(m.sort_order, 14) + 1,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'tender'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema, v_schema);

    -- ── Aksi ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('masa-sanggah', 'data_list', 'data', 'list', 'Buka Masa Sanggah', 0, NOW(), NOW()),
            ('masa-sanggah', 'masa_sanggah_list', 'masa_sanggah', 'list', 'Daftar masa sanggah per paket', 0, NOW(), NOW()),
            ('masa-sanggah', 'masa_sanggah_get', 'masa_sanggah', 'get', 'Detail masa sanggah satu paket', 0, NOW(), NOW()),
            ('masa-sanggah', 'masa_sanggah_detail', 'masa_sanggah', 'detail', 'Tinjau satu sanggah', 0, NOW(), NOW()),
            ('masa-sanggah', 'masa_sanggah_catat', 'masa_sanggah', 'catat', 'Catat sanggah atas nama penyedia', 1, NOW(), NOW()),
            ('masa-sanggah', 'masa_sanggah_ajukan', 'masa_sanggah', 'ajukan', 'Ajukan sanggah (penyedia)', 1, NOW(), NOW()),
            ('masa-sanggah', 'masa_sanggah_dokumen_upload', 'masa_sanggah', 'dokumen_upload', 'Unggah dokumen sanggah', 1, NOW(), NOW()),
            ('masa-sanggah', 'masa_sanggah_dokumen_delete', 'masa_sanggah', 'dokumen_delete', 'Hapus dokumen sanggah', 1, NOW(), NOW()),
            ('masa-sanggah', 'masa_sanggah_putuskan', 'masa_sanggah', 'putuskan', 'Putuskan sanggah', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- ── developer + tim-pengadaan: modul + semua aksi ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'masa-sanggah', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'masa-sanggah')
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'masa-sanggah' AND a.action_id <> 'masa_sanggah_ajukan'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- ── vendor (own-data): hanya aksi sisi penyedia ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'vendor', 'masa-sanggah', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
          AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'masa-sanggah')
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'masa-sanggah'
          AND a.action_id IN ('data_list', 'masa_sanggah_list', 'masa_sanggah_get', 'masa_sanggah_ajukan', 'masa_sanggah_dokumen_upload', 'masa_sanggah_dokumen_delete')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- ── Tautan tahap ↔ modul (md_tahap_module) ──
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            INSERT INTO %1$I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
            SELECT t.tahap_id, 'masa-sanggah', NOW(), NOW()
            FROM %1$I.md_tahap t
            WHERE t.tahap_kode = 'masa_sanggah'
              AND NOT EXISTS (SELECT 1 FROM %1$I.md_tahap_module x WHERE x.tahap_id = t.tahap_id AND x.module_id = 'masa-sanggah')
        $sql$, v_schema);
    END IF;

    RAISE NOTICE '172: modul masa-sanggah terdaftar (schema %).', v_schema;
END $$;
