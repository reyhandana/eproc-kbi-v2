-- =============================================================================
-- 257 — Registrasi modul Beauty Contest per penyedia (edit, process, ba, view) + aksi kertas kerja
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc) — sama dengan search_path koneksi Node.
-- Prasyarat: 256 (skema per penyedia), 228 (procurement-process), 171 (stage-beauty-contest)
-- Perubahan:
--   • Modul onmenu=0 (dibuka sebagai dialog dari kertas kerja Proses Pengadaan / daftar Beauty Contest):
--       stage-beauty-contest-edit    — setup sesi per penyedia (jadwal, metode, PIC, bahan)
--       stage-beauty-contest-process — ruang kerja sesi: mulai/selesai, kehadiran, penilaian, berkas
--       stage-beauty-contest-ba      — berita acara (.docx otomatis)
--       stage-beauty-contest-view    — detail baca-saja sesi (riwayat)
--   • procurement-process: aksi beauty_contest_ringkas + beauty_contest_batal
--   • Hak: developer + tim-pengadaan (penuh) untuk semua modul/aksi baru
--
-- Idempoten. Eksekusi setelah konfirmasi (target + skrip):
--   bash ./script/run-pg-sql.sh docs/database/script/257_beauty_contest_modul_per_vendor.sql
-- Setelah sukses: restart API / login ulang bila RBAC belum terbaca.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_gid text;
    v_mid text;
    v_menu text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Menu mengikuti induk (procurement-process).
    EXECUTE format(
        $sql$ SELECT menu FROM %I.fw_modules WHERE module_id = 'procurement-process' $sql$,
        v_schema
    ) INTO v_menu;
    v_menu := COALESCE(v_menu, '010;Pre Procurement;ti ti-inbox/');

    -- ── Modul ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_modules (
            module_id, module, name, description, menu, icon,
            active, onmenu, onview, sort_order, slug, created_at, updated_at
        )
        SELECT m.module_id, m.module, m.name, m.description, %2$L, m.icon,
               1, 0, 'panel', m.sort_order, md5(random()::text || clock_timestamp()::text), NOW(), NOW()
          FROM (VALUES
            ('stage-beauty-contest-edit', 'StageBeautyContestEdit', 'Setup Beauty Contest',
             'Setup sesi beauty contest per penyedia — dibuka sebagai dialog dari kertas kerja Proses Pengadaan.', 'ti ti-trophy', 144),
            ('stage-beauty-contest-process', 'StageBeautyContestProcess', 'Ruang Kerja Beauty Contest',
             'Ruang kerja satu sesi beauty contest: mulai/selesai, kehadiran, penilaian, dan berkas.', 'ti ti-presentation', 145),
            ('stage-beauty-contest-ba', 'StageBeautyContestBa', 'Berita Acara Beauty Contest',
             'Penyusunan berita acara beauty contest — dibuka sebagai dialog dari ruang kerja / Proses Pengadaan.', 'ti ti-file-text', 146),
            ('stage-beauty-contest-view', 'StageBeautyContestView', 'Detail Sesi Beauty Contest',
             'Detail baca-saja satu sesi beauty contest (riwayat).', 'ti ti-eye', 147)
          ) AS m(module_id, module, name, description, icon, sort_order)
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

    -- ── Aksi ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('stage-beauty-contest-edit', 'data_list', 'data', 'list', 'Buka setup beauty contest', 0, NOW(), NOW()),
            ('stage-beauty-contest-edit', 'beauty_contest_get', 'beauty_contest', 'get', 'Baca konteks setup sesi beauty contest', 0, NOW(), NOW()),
            ('stage-beauty-contest-edit', 'beauty_contest_save', 'beauty_contest', 'save', 'Simpan jadwal sesi beauty contest', 1, NOW(), NOW()),
            ('stage-beauty-contest-edit', 'beauty_contest_berkas_upload', 'beauty_contest', 'berkas_upload', 'Unggah bahan beauty contest', 1, NOW(), NOW()),
            ('stage-beauty-contest-edit', 'beauty_contest_berkas_delete', 'beauty_contest', 'berkas_delete', 'Hapus bahan beauty contest', 1, NOW(), NOW()),

            ('stage-beauty-contest-process', 'data_list', 'data', 'list', 'Buka ruang kerja beauty contest', 0, NOW(), NOW()),
            ('stage-beauty-contest-process', 'beauty_contest_get', 'beauty_contest', 'get', 'Baca ruang kerja sesi beauty contest', 0, NOW(), NOW()),
            ('stage-beauty-contest-process', 'beauty_contest_mulai', 'beauty_contest', 'mulai', 'Mulai sesi beauty contest', 1, NOW(), NOW()),
            ('stage-beauty-contest-process', 'beauty_contest_selesai', 'beauty_contest', 'selesai', 'Selesaikan sesi beauty contest', 1, NOW(), NOW()),
            ('stage-beauty-contest-process', 'beauty_contest_presensi_set', 'beauty_contest', 'presensi_set', 'Catat kehadiran penyedia (atas nama)', 1, NOW(), NOW()),
            ('stage-beauty-contest-process', 'beauty_contest_presensi_verifikasi', 'beauty_contest', 'presensi_verifikasi', 'Verifikasi kehadiran penyedia', 1, NOW(), NOW()),
            ('stage-beauty-contest-process', 'beauty_contest_skor_set', 'beauty_contest', 'skor_set', 'Isi skor dan catatan penilaian', 1, NOW(), NOW()),
            ('stage-beauty-contest-process', 'beauty_contest_berkas_upload', 'beauty_contest', 'berkas_upload', 'Unggah berkas sesi beauty contest', 1, NOW(), NOW()),
            ('stage-beauty-contest-process', 'beauty_contest_berkas_delete', 'beauty_contest', 'berkas_delete', 'Hapus berkas sesi beauty contest', 1, NOW(), NOW()),

            ('stage-beauty-contest-ba', 'data_list', 'data', 'list', 'Buka penyusunan berita acara', 0, NOW(), NOW()),
            ('stage-beauty-contest-ba', 'ba_get', 'ba', 'get', 'Baca bahan berita acara beauty contest', 0, NOW(), NOW()),
            ('stage-beauty-contest-ba', 'ba_simpan', 'ba', 'simpan', 'Simpan berita acara beauty contest dan hasilkan dokumen', 1, NOW(), NOW()),

            ('stage-beauty-contest-view', 'data_list', 'data', 'list', 'Buka detail sesi beauty contest', 0, NOW(), NOW()),
            ('stage-beauty-contest-view', 'beauty_contest_get', 'beauty_contest', 'get', 'Baca detail sesi beauty contest', 0, NOW(), NOW()),

            ('procurement-process', 'beauty_contest_ringkas', 'beauty_contest', 'ringkas', 'Ringkasan operasional tahap Beauty Contest', 0, NOW(), NOW()),
            ('procurement-process', 'beauty_contest_batal', 'beauty_contest', 'batal', 'Batalkan sesi beauty contest penyedia', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET
            "option" = EXCLUDED."option",
            action = EXCLUDED.action,
            description = EXCLUDED.description,
            log = EXCLUDED.log,
            updated_at = NOW()
    $sql$, v_schema);

    -- ── Hak: developer (wajib) + tim-pengadaan ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        FOREACH v_mid IN ARRAY ARRAY[
            'stage-beauty-contest-edit', 'stage-beauty-contest-process',
            'stage-beauty-contest-ba', 'stage-beauty-contest-view'
        ]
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

        -- Aksi baru di procurement-process.
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'procurement-process'
              AND a.action_id IN ('beauty_contest_ringkas', 'beauty_contest_batal')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '257: modul beauty contest per penyedia siap (schema %).', v_schema;
END $$;
