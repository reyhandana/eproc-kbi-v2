-- =============================================================================
-- 170 — Modul aanwijzing (daftar aanwijzing per paket + jadwal, kehadiran, forum, finalisasi, berkas)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 045/154 (tabel aanwijzing*), md_tahap, md_tahap_module (078), modul tender terdaftar
-- Perubahan:
--   fw_modules        modul aanwijzing (menu mengikuti tender, onmenu=1, tepat setelah tender)
--   fw_actions / hak  data_list, aanwijzing_list|get|upsert|presensi_set|presensi_verifikasi|
--                     tanya_insert|jawab|finalisasi_set|berkas_upload|berkas_delete
--                     → developer + tim-pengadaan: semua aksi
--                     → vendor (own-data): data_list, list, get, presensi_set, tanya_insert, berkas_upload
--   md_tahap_module   tautan tahap `aanwijzing` ↔ modul aanwijzing
-- Tidak ada tabel baru (tabel aanwijzing* sudah ada). Idempoten.
-- Eksekusi manual / setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/170_register_aanwijzing_module.sql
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
    IF to_regclass(format('%I.aanwijzing_berkas', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.aanwijzing_berkas tidak ditemukan. Jalankan skrip 154 terlebih dahulu.', v_schema;
    END IF;
    EXECUTE format('SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L', v_schema, 'tender') INTO v_cnt;
    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Modul tender belum terdaftar (dipakai sebagai acuan menu).';
    END IF;

    -- ── Modul: menu mengikuti tender ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'aanwijzing', 'Aanwijzing', 'Aanwijzing',
               'Jadwalkan aanwijzing paket, verifikasi kehadiran penyedia, jawab pertanyaan, finalisasi hasil, dan kelola berita acara.',
               m.menu, 'pi pi-comments', 1, 1, COALESCE(m.onview, 'tabpanel'), COALESCE(m.sort_order, 14) + 1,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'tender'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema, v_schema);

    -- ── Aksi ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('aanwijzing', 'data_list', 'data', 'list', 'Buka Aanwijzing', 0, NOW(), NOW()),
            ('aanwijzing', 'aanwijzing_list', 'aanwijzing', 'list', 'Daftar aanwijzing per paket', 0, NOW(), NOW()),
            ('aanwijzing', 'aanwijzing_get', 'aanwijzing', 'get', 'Detail aanwijzing satu paket', 0, NOW(), NOW()),
            ('aanwijzing', 'aanwijzing_upsert', 'aanwijzing', 'upsert', 'Jadwalkan / ubah aanwijzing', 1, NOW(), NOW()),
            ('aanwijzing', 'aanwijzing_presensi_set', 'aanwijzing', 'presensi_set', 'Kirim kehadiran penyedia', 1, NOW(), NOW()),
            ('aanwijzing', 'aanwijzing_presensi_verifikasi', 'aanwijzing', 'presensi_verifikasi', 'Verifikasi kehadiran penyedia', 1, NOW(), NOW()),
            ('aanwijzing', 'aanwijzing_tanya_insert', 'aanwijzing', 'tanya_insert', 'Kirim pertanyaan penyedia', 0, NOW(), NOW()),
            ('aanwijzing', 'aanwijzing_jawab', 'aanwijzing', 'jawab', 'Jawab pertanyaan penyedia', 1, NOW(), NOW()),
            ('aanwijzing', 'aanwijzing_finalisasi_set', 'aanwijzing', 'finalisasi_set', 'Finalisasi tanya jawab', 1, NOW(), NOW()),
            ('aanwijzing', 'aanwijzing_berkas_upload', 'aanwijzing', 'berkas_upload', 'Unggah berkas / bukti kehadiran', 1, NOW(), NOW()),
            ('aanwijzing', 'aanwijzing_berkas_delete', 'aanwijzing', 'berkas_delete', 'Hapus berkas aanwijzing', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- ── developer + tim-pengadaan: modul + semua aksi ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'aanwijzing', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'aanwijzing')
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'aanwijzing' AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- ── vendor (own-data): hanya aksi sisi penyedia ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'vendor', 'aanwijzing', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
          AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'aanwijzing')
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'aanwijzing'
          AND a.action_id IN ('data_list', 'aanwijzing_list', 'aanwijzing_get', 'aanwijzing_presensi_set', 'aanwijzing_tanya_insert', 'aanwijzing_berkas_upload')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- ── Tautan tahap ↔ modul (md_tahap_module) ──
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            INSERT INTO %1$I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
            SELECT t.tahap_id, 'aanwijzing', NOW(), NOW()
            FROM %1$I.md_tahap t
            WHERE t.tahap_kode = 'aanwijzing'
              AND NOT EXISTS (SELECT 1 FROM %1$I.md_tahap_module x WHERE x.tahap_id = t.tahap_id AND x.module_id = 'aanwijzing')
        $sql$, v_schema);
    END IF;

    RAISE NOTICE '170: modul aanwijzing terdaftar (schema %).', v_schema;
END $$;
