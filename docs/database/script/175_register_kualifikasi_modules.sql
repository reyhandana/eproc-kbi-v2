-- =============================================================================
-- 175 — Modul prakualifikasi + pascakualifikasi (daftar per paket + pengaturan, penilaian, keputusan, dokumen)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 174 (tabel kualifikasi*), md_tahap (prakualifikasi/pascakualifikasi), md_tahap_module (078), modul tender terdaftar
-- Perubahan (untuk SETIAP modul X ∈ {prakualifikasi, pascakualifikasi}):
--   fw_modules        modul X (menu mengikuti tender, onmenu=1, setelah tender)
--   fw_actions / hak  data_list, X_list|get|upsert|nilai_set|keputusan_set|dokumen_upload|dokumen_delete
--                     → developer + tim-pengadaan: semua aksi kecuali `X_dokumen_upload` (khusus penyedia)
--                     → vendor (own-data): data_list, X_list, X_get, X_dokumen_upload, X_dokumen_delete
--   md_tahap_module   tautan tahap X ↔ modul X
-- Aksi gerbang tahap di modul paket (stage_prakualifikasi_* / stage_pascakualifikasi_*) sudah ada (skrip 162).
-- Tidak ada tabel baru di skrip ini. Idempoten.
-- Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/175_register_kualifikasi_modules.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_kode text;
    v_nama text;
    v_desc text;
    v_icon text;
    v_gid text;
    v_cnt int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.kualifikasi_dokumen', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.kualifikasi_dokumen tidak ditemukan. Jalankan skrip 174 terlebih dahulu.', v_schema;
    END IF;
    EXECUTE format('SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L', v_schema, 'tender') INTO v_cnt;
    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Modul tender belum terdaftar (dipakai sebagai acuan menu).';
    END IF;

    FOREACH v_kode IN ARRAY ARRAY['prakualifikasi', 'pascakualifikasi']
    LOOP
        v_nama := CASE v_kode WHEN 'prakualifikasi' THEN 'Prakualifikasi' ELSE 'Pascakualifikasi' END;
        v_icon := CASE v_kode WHEN 'prakualifikasi' THEN 'pi pi-verified' ELSE 'pi pi-shield' END;
        v_desc := CASE v_kode
            WHEN 'prakualifikasi' THEN 'Atur ambang lulus, nilai kualifikasi penyedia sebelum penawaran, putuskan lolos atau tidak lolos, atau unggah dokumen kualifikasi Anda.'
            ELSE 'Atur ambang lulus, verifikasi dan nilai kualifikasi penyedia setelah harga diketahui, putuskan lolos atau tidak lolos, atau unggah dokumen kualifikasi Anda.' END;

        -- ── Modul: menu mengikuti tender ──
        EXECUTE format($sql$
            INSERT INTO %I.fw_modules
                (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
            SELECT %L, %L, %L, %L,
                   m.menu, %L, 1, 1, COALESCE(m.onview, 'tabpanel'), COALESCE(m.sort_order, 14) + 1,
                   md5(random()::text || clock_timestamp()::text), NOW(), NOW()
            FROM %I.fw_modules m WHERE m.module_id = 'tender'
            ON CONFLICT (module_id) DO NOTHING
        $sql$, v_schema, v_kode, initcap(v_kode), v_nama, v_desc, v_icon, v_schema);

        -- ── Aksi ──
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            VALUES
                (%2$L, 'data_list', 'data', 'list', %3$L, 0, NOW(), NOW()),
                (%2$L, %2$L || '_list', %2$L, 'list', 'Daftar per paket', 0, NOW(), NOW()),
                (%2$L, %2$L || '_get', %2$L, 'get', 'Detail satu paket', 0, NOW(), NOW()),
                (%2$L, %2$L || '_upsert', %2$L, 'upsert', 'Atur ambang lulus, jadwal, dan status penilaian', 1, NOW(), NOW()),
                (%2$L, %2$L || '_nilai_set', %2$L, 'nilai_set', 'Simpan penilaian penyedia', 1, NOW(), NOW()),
                (%2$L, %2$L || '_keputusan_set', %2$L, 'keputusan_set', 'Putuskan lolos atau tidak lolos', 1, NOW(), NOW()),
                (%2$L, %2$L || '_dokumen_upload', %2$L, 'dokumen_upload', 'Unggah dokumen kualifikasi (penyedia)', 1, NOW(), NOW()),
                (%2$L, %2$L || '_dokumen_delete', %2$L, 'dokumen_delete', 'Hapus dokumen kualifikasi', 1, NOW(), NOW())
            ON CONFLICT (module_id, action_id) DO UPDATE
            SET "option" = EXCLUDED."option", action = EXCLUDED.action,
                description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
        $sql$, v_schema, v_kode, 'Buka ' || v_nama);

        -- ── developer + tim-pengadaan: modul + semua aksi kecuali unggah (khusus penyedia) ──
        FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
        LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
                SELECT %2$L, %3$L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                  AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = %3$L)
                ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$, v_schema, v_gid, v_kode);
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
                FROM %1$I.fw_actions a
                WHERE a.module_id = %3$L AND a.action_id <> %3$L || '_dokumen_upload'
                  AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, v_kode);
        END LOOP;

        -- ── vendor (own-data): hanya aksi sisi penyedia ──
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT 'vendor', %2$L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_kode);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = %2$L
              AND a.action_id IN ('data_list', %2$L || '_list', %2$L || '_get', %2$L || '_dokumen_upload', %2$L || '_dokumen_delete')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_kode);

        -- ── Tautan tahap ↔ modul (md_tahap_module) ──
        IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
            EXECUTE format($sql$
                INSERT INTO %1$I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
                SELECT t.tahap_id, %2$L, NOW(), NOW()
                FROM %1$I.md_tahap t
                WHERE t.tahap_kode = %2$L
                  AND NOT EXISTS (SELECT 1 FROM %1$I.md_tahap_module x WHERE x.tahap_id = t.tahap_id AND x.module_id = %2$L)
            $sql$, v_schema, v_kode);
        END IF;

        RAISE NOTICE '175: modul % terdaftar (schema %).', v_kode, v_schema;
    END LOOP;
END $$;
