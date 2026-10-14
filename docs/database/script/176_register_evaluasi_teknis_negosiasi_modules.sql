-- =============================================================================
-- 176 — Modul evaluasi-teknis + negosiasi (daftar per paket + penilaian teknis / negosiasi penyedia)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: tabel evaluasi_penilaian* (157), negosiasi + negosiasi_rincian (049/158), md_tahap, md_tahap_module (078), modul tender terdaftar
-- Perubahan (untuk SETIAP modul):
--   fw_modules        modul (menu mengikuti tender, onmenu=1, setelah tender)
--   fw_actions / hak  evaluasi-teknis: data_list, evaluasi_teknis_list|get|simpan|final|buka
--                     negosiasi      : data_list, negosiasi_list|get|detail|simpan|ba_upload|ba_ajukan
--                     → developer + tim-pengadaan: semua aksi
--                     → executive (baca saja): data_list, *_list, *_get (+ negosiasi_detail)
--                     → vendor: tidak diberi hak (fitur khusus panitia)
--   md_tahap_module   tautan tahap evaluasi_teknis ↔ evaluasi-teknis, klarifikasi_negosiasi ↔ negosiasi
-- Tidak ada tabel baru. Idempoten.
-- Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/176_register_evaluasi_teknis_negosiasi_modules.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    -- Definisi modul: module_id, nama kelas, nama tampil, deskripsi, ikon, kode tahap, aksi [action_id, option, action, deskripsi, log, baca(1=executive boleh)]
    v_defs jsonb := $json$[
      {"id": "evaluasi-teknis", "kelas": "EvaluasiTeknis", "nama": "Evaluasi Teknis",
       "desc": "Isi matriks penilaian teknis penyedia, finalisasi peringkat, dan buka kembali penilaian bila perlu.",
       "icon": "pi pi-star", "tahap": "evaluasi_teknis",
       "aksi": [
         ["data_list", "data", "list", "Buka Evaluasi Teknis", 0, 1],
         ["evaluasi_teknis_list", "evaluasi_teknis", "list", "Daftar evaluasi teknis per paket", 0, 1],
         ["evaluasi_teknis_get", "evaluasi_teknis", "get", "Detail penilaian teknis satu paket", 0, 1],
         ["evaluasi_teknis_simpan", "evaluasi_teknis", "simpan", "Simpan penilaian teknis (draf)", 1, 0],
         ["evaluasi_teknis_final", "evaluasi_teknis", "final", "Finalisasi penilaian teknis", 1, 0],
         ["evaluasi_teknis_buka", "evaluasi_teknis", "buka", "Buka kembali penilaian teknis", 1, 0]
       ]},
      {"id": "negosiasi", "kelas": "Negosiasi", "nama": "Negosiasi",
       "desc": "Catat klarifikasi dan negosiasi harga dengan penyedia per ronde, unggah dan ajukan berita acara.",
       "icon": "pi pi-comments", "tahap": "klarifikasi_negosiasi",
       "aksi": [
         ["data_list", "data", "list", "Buka Negosiasi", 0, 1],
         ["negosiasi_list", "negosiasi", "list", "Daftar negosiasi per paket", 0, 1],
         ["negosiasi_get", "negosiasi", "get", "Daftar penyedia negosiasi satu paket", 0, 1],
         ["negosiasi_detail", "negosiasi", "detail", "Detail negosiasi satu penyedia", 0, 1],
         ["negosiasi_simpan", "negosiasi", "simpan", "Simpan negosiasi", 1, 0],
         ["negosiasi_ba_upload", "negosiasi", "ba_upload", "Unggah berita acara negosiasi", 1, 0],
         ["negosiasi_ba_ajukan", "negosiasi", "ba_ajukan", "Ajukan berita acara negosiasi", 1, 0]
       ]}
    ]$json$::jsonb;
    v_def jsonb;
    v_aksi jsonb;
    v_id text;
    v_gid text;
    v_cnt int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.evaluasi_penilaian', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.evaluasi_penilaian tidak ditemukan. Jalankan skrip 157 terlebih dahulu.', v_schema;
    END IF;
    IF to_regclass(format('%I.negosiasi_rincian', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.negosiasi_rincian tidak ditemukan. Jalankan skrip 158 terlebih dahulu.', v_schema;
    END IF;
    EXECUTE format('SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L', v_schema, 'tender') INTO v_cnt;
    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Modul tender belum terdaftar (dipakai sebagai acuan menu).';
    END IF;

    FOR v_def IN SELECT * FROM jsonb_array_elements(v_defs)
    LOOP
        v_id := v_def->>'id';

        -- ── Modul: menu mengikuti tender ──
        EXECUTE format($sql$
            INSERT INTO %I.fw_modules
                (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
            SELECT %L, %L, %L, %L,
                   m.menu, %L, 1, 1, COALESCE(m.onview, 'tabpanel'), COALESCE(m.sort_order, 14) + 1,
                   md5(random()::text || clock_timestamp()::text), NOW(), NOW()
            FROM %I.fw_modules m WHERE m.module_id = 'tender'
            ON CONFLICT (module_id) DO NOTHING
        $sql$, v_schema, v_id, v_def->>'kelas', v_def->>'nama', v_def->>'desc', v_def->>'icon', v_schema);

        -- ── Aksi ──
        FOR v_aksi IN SELECT * FROM jsonb_array_elements(v_def->'aksi')
        LOOP
            EXECUTE format($sql$
                INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
                VALUES (%L, %L, %L, %L, %L, %s, NOW(), NOW())
                ON CONFLICT (module_id, action_id) DO UPDATE
                SET "option" = EXCLUDED."option", action = EXCLUDED.action,
                    description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
            $sql$, v_schema, v_id, v_aksi->>0, v_aksi->>1, v_aksi->>2, v_aksi->>3, v_aksi->>4);
        END LOOP;

        -- ── developer + tim-pengadaan: modul + semua aksi ──
        FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
        LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
                SELECT %2$L, %3$L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                  AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = %3$L)
                ON CONFLICT (group_id, module_id) DO NOTHING
            $sql$, v_schema, v_gid, v_id);
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
                FROM %1$I.fw_actions a
                WHERE a.module_id = %3$L AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, v_id);
        END LOOP;

        -- ── executive: baca saja ──
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT 'executive', %2$L, NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_id);
        FOR v_aksi IN SELECT * FROM jsonb_array_elements(v_def->'aksi') WHERE (value->>5)::int = 1
        LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT 'executive', %2$L, %3$L, NOW(), NOW()
                WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_id, v_aksi->>0);
        END LOOP;

        -- ── Tautan tahap ↔ modul (md_tahap_module) ──
        IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
            EXECUTE format($sql$
                INSERT INTO %1$I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
                SELECT t.tahap_id, %2$L, NOW(), NOW()
                FROM %1$I.md_tahap t
                WHERE t.tahap_kode = %3$L
                  AND NOT EXISTS (SELECT 1 FROM %1$I.md_tahap_module x WHERE x.tahap_id = t.tahap_id AND x.module_id = %2$L)
            $sql$, v_schema, v_id, v_def->>'tahap');
        END IF;

        RAISE NOTICE '176: modul % terdaftar (schema %).', v_id, v_schema;
    END LOOP;
END $$;
