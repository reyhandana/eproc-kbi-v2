-- =============================================================================
-- 171 — Modul beauty-contest (daftar sesi beauty contest per paket + jadwal, kehadiran, penilaian, berita acara)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 155 (beauty_contest_sesi / beauty_contest / beauty_contest_berkas), md_tahap, md_tahap_module (078), modul tender terdaftar
-- Perubahan:
--   fw_modules        modul beauty-contest (menu mengikuti tender, onmenu=1, tepat setelah tender)
--   fw_actions / hak  data_list, beauty_contest_list|get|upsert|presensi_set|presensi_verifikasi|skor_set|berkas_upload|berkas_delete
--                     → developer + tim-pengadaan: semua aksi
--                     → vendor (own-data): data_list, list, get, presensi_set, berkas_upload (bukti kehadiran)
--   md_tahap_module   tautan tahap `beauty_contest` ↔ modul beauty-contest
-- Tidak ada tabel baru. Idempoten.
-- Eksekusi manual / setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/171_register_beauty_contest_module.sql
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
    IF to_regclass(format('%I.beauty_contest_berkas', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.beauty_contest_berkas tidak ditemukan. Jalankan skrip 155 terlebih dahulu.', v_schema;
    END IF;
    EXECUTE format('SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L', v_schema, 'tender') INTO v_cnt;
    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Modul tender belum terdaftar (dipakai sebagai acuan menu).';
    END IF;

    -- ── Modul: menu mengikuti tender ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'beauty-contest', 'BeautyContest', 'Beauty Contest',
               'Jadwalkan beauty contest paket, verifikasi kehadiran penyedia, isi penilaian presentasi, dan kelola berita acara.',
               m.menu, 'pi pi-star', 1, 1, COALESCE(m.onview, 'tabpanel'), COALESCE(m.sort_order, 14) + 1,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'tender'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema, v_schema);

    -- ── Aksi ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('beauty-contest', 'data_list', 'data', 'list', 'Buka Beauty Contest', 0, NOW(), NOW()),
            ('beauty-contest', 'beauty_contest_list', 'beauty_contest', 'list', 'Daftar beauty contest per paket', 0, NOW(), NOW()),
            ('beauty-contest', 'beauty_contest_get', 'beauty_contest', 'get', 'Detail beauty contest satu paket', 0, NOW(), NOW()),
            ('beauty-contest', 'beauty_contest_upsert', 'beauty_contest', 'upsert', 'Jadwalkan / ubah beauty contest', 1, NOW(), NOW()),
            ('beauty-contest', 'beauty_contest_presensi_set', 'beauty_contest', 'presensi_set', 'Kirim kehadiran penyedia', 1, NOW(), NOW()),
            ('beauty-contest', 'beauty_contest_presensi_verifikasi', 'beauty_contest', 'presensi_verifikasi', 'Verifikasi kehadiran penyedia', 1, NOW(), NOW()),
            ('beauty-contest', 'beauty_contest_skor_set', 'beauty_contest', 'skor_set', 'Isi penilaian penyedia', 1, NOW(), NOW()),
            ('beauty-contest', 'beauty_contest_berkas_upload', 'beauty_contest', 'berkas_upload', 'Unggah berkas / bukti kehadiran', 1, NOW(), NOW()),
            ('beauty-contest', 'beauty_contest_berkas_delete', 'beauty_contest', 'berkas_delete', 'Hapus berkas beauty contest', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- ── developer + tim-pengadaan: modul + semua aksi ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'beauty-contest', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'beauty-contest')
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'beauty-contest' AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- ── vendor (own-data): hanya aksi sisi penyedia ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'vendor', 'beauty-contest', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
          AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'beauty-contest')
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'beauty-contest'
          AND a.action_id IN ('data_list', 'beauty_contest_list', 'beauty_contest_get', 'beauty_contest_presensi_set', 'beauty_contest_berkas_upload')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- ── Tautan tahap ↔ modul (md_tahap_module) ──
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            INSERT INTO %1$I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
            SELECT t.tahap_id, 'beauty-contest', NOW(), NOW()
            FROM %1$I.md_tahap t
            WHERE t.tahap_kode = 'beauty_contest'
              AND NOT EXISTS (SELECT 1 FROM %1$I.md_tahap_module x WHERE x.tahap_id = t.tahap_id AND x.module_id = 'beauty-contest')
        $sql$, v_schema);
    END IF;

    RAISE NOTICE '171: modul beauty-contest terdaftar (schema %).', v_schema;
END $$;
