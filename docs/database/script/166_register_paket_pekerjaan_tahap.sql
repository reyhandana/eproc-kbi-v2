-- =============================================================================
-- 166 — paket-pekerjaan: aksi tahap untuk penyedia (Ikuti Tahapan)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 165 (modul paket-pekerjaan), md_tahap
-- Isi      : - tahap_list (daftar tahapan paket yang diikuti)
--            - tahap_{kode}_get untuk SEMUA md_tahap.tahap_kode (tampilan milik penyedia)
--            - tahap_{kode}_act untuk tahap interaktif: aanwijzing, beauty_contest, penawaran_harga, masa_sanggah
-- Hak      : developer + vendor (executive & tim-pengadaan tidak diberi)
-- Idempoten. Tidak ada tabel baru. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/166_register_paket_pekerjaan_tahap.sql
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
    EXECUTE format('SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L', v_schema, 'paket-pekerjaan') INTO v_cnt;
    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Modul paket-pekerjaan belum terdaftar. Jalankan skrip 165 terlebih dahulu.';
    END IF;

    -- Daftar tahapan.
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES ('paket-pekerjaan', 'tahap_list', 'tahap', 'list', 'Daftar tahapan paket yang saya ikuti', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action, description = EXCLUDED.description, updated_at = NOW()
    $sql$, v_schema);

    -- Tampilan tahap untuk semua kode tahap master.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        SELECT 'paket-pekerjaan', 'tahap_' || t.tahap_kode || '_get', 'tahap', 'get', 'Lihat tahap ' || t.tahap_kode, 0, NOW(), NOW()
        FROM %1$I.md_tahap t
        ON CONFLICT (module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- Aksi tulis untuk tahap interaktif.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        SELECT 'paket-pekerjaan', 'tahap_' || t.tahap_kode || '_act', 'tahap', 'act', 'Kirim data tahap ' || t.tahap_kode, 1, NOW(), NOW()
        FROM %1$I.md_tahap t
        WHERE t.tahap_kode IN ('aanwijzing', 'beauty_contest', 'penawaran_harga', 'masa_sanggah')
        ON CONFLICT (module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- developer + vendor: semua aksi tahap.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'paket-pekerjaan' AND a.action_id LIKE 'tahap\_%%'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '166: aksi tahap penyedia terdaftar di modul paket-pekerjaan (schema %).', v_schema;
END $$;
