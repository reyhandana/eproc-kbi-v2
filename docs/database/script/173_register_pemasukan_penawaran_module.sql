-- =============================================================================
-- 173 — Modul pemasukan-penawaran (daftar tahap pemasukan SPH per paket + buka penawaran, pemeriksaan, pengiriman penawaran)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 156 (penawaran_pemeriksaan / penawaran_rincian), bidding_*, md_tahap, md_tahap_module (078), modul tender terdaftar
-- Perubahan:
--   fw_modules        modul pemasukan-penawaran (menu mengikuti tender, onmenu=1, tepat setelah tender)
--   fw_actions / hak  data_list, penawaran_list|get|submission_buka|periksa_get|dokumen_verifikasi|rincian_set|harga_koreksi|periksa_set|submit|dokumen_upload
--                     → developer + tim-pengadaan: semua aksi kecuali `submit` dan `dokumen_upload` (khusus penyedia)
--                     → vendor (own-data): data_list, list, get, submit, dokumen_upload
--   md_tahap_module   tautan tahap `penawaran_harga` ↔ modul pemasukan-penawaran
-- Tidak ada tabel baru. Idempoten.
-- Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/173_register_pemasukan_penawaran_module.sql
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
    IF to_regclass(format('%I.penawaran_pemeriksaan', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.penawaran_pemeriksaan tidak ditemukan. Jalankan skrip 156 terlebih dahulu.', v_schema;
    END IF;
    EXECUTE format('SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L', v_schema, 'tender') INTO v_cnt;
    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Modul tender belum terdaftar (dipakai sebagai acuan menu).';
    END IF;

    -- ── Modul: menu mengikuti tender ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'pemasukan-penawaran', 'PemasukanPenawaran', 'Pemasukan Penawaran',
               'Pantau penawaran harga penyedia, buka penawaran, periksa kelengkapan dokumen dan harga, atau kirim penawaran Anda.',
               m.menu, 'pi pi-inbox', 1, 1, COALESCE(m.onview, 'tabpanel'), COALESCE(m.sort_order, 14) + 1,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'tender'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema, v_schema);

    -- ── Aksi ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('pemasukan-penawaran', 'data_list', 'data', 'list', 'Buka Pemasukan Penawaran', 0, NOW(), NOW()),
            ('pemasukan-penawaran', 'penawaran_list', 'penawaran', 'list', 'Daftar pemasukan penawaran per paket', 0, NOW(), NOW()),
            ('pemasukan-penawaran', 'penawaran_get', 'penawaran', 'get', 'Detail pemasukan penawaran satu paket', 0, NOW(), NOW()),
            ('pemasukan-penawaran', 'penawaran_submission_buka', 'penawaran', 'submission_buka', 'Buka (unseal) penawaran', 1, NOW(), NOW()),
            ('pemasukan-penawaran', 'penawaran_periksa_get', 'penawaran', 'periksa_get', 'Detail pemeriksaan penawaran penyedia', 0, NOW(), NOW()),
            ('pemasukan-penawaran', 'penawaran_dokumen_verifikasi', 'penawaran', 'dokumen_verifikasi', 'Verifikasi dokumen penawaran', 1, NOW(), NOW()),
            ('pemasukan-penawaran', 'penawaran_rincian_set', 'penawaran', 'rincian_set', 'Simpan rincian harga penawaran', 1, NOW(), NOW()),
            ('pemasukan-penawaran', 'penawaran_harga_koreksi', 'penawaran', 'harga_koreksi', 'Koreksi harga dan TKDN penawaran', 1, NOW(), NOW()),
            ('pemasukan-penawaran', 'penawaran_periksa_set', 'penawaran', 'periksa_set', 'Keputusan pemeriksaan penawaran', 1, NOW(), NOW()),
            ('pemasukan-penawaran', 'penawaran_submit', 'penawaran', 'submit', 'Kirim penawaran (penyedia)', 1, NOW(), NOW()),
            ('pemasukan-penawaran', 'penawaran_dokumen_upload', 'penawaran', 'dokumen_upload', 'Unggah dokumen penawaran (penyedia)', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- ── developer + tim-pengadaan: modul + semua aksi ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'pemasukan-penawaran', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'pemasukan-penawaran')
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'pemasukan-penawaran' AND a.action_id NOT IN ('penawaran_submit', 'penawaran_dokumen_upload')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- ── vendor (own-data): hanya aksi sisi penyedia ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'vendor', 'pemasukan-penawaran', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
          AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'pemasukan-penawaran')
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'vendor', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'pemasukan-penawaran'
          AND a.action_id IN ('data_list', 'penawaran_list', 'penawaran_get', 'penawaran_submit', 'penawaran_dokumen_upload')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'vendor')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- ── Tautan tahap ↔ modul (md_tahap_module) ──
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            INSERT INTO %1$I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
            SELECT t.tahap_id, 'pemasukan-penawaran', NOW(), NOW()
            FROM %1$I.md_tahap t
            WHERE t.tahap_kode = 'penawaran_harga'
              AND NOT EXISTS (SELECT 1 FROM %1$I.md_tahap_module x WHERE x.tahap_id = t.tahap_id AND x.module_id = 'pemasukan-penawaran')
        $sql$, v_schema);
    END IF;

    RAISE NOTICE '173: modul pemasukan-penawaran terdaftar (schema %).', v_schema;
END $$;
