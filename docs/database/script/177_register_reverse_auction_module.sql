-- =============================================================================
-- 177 — Modul reverse-auction (daftar lelang per paket + konfigurasi/buka/tutup, leaderboard, bid penyedia)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: tabel lelang + lelang_bid (074), md_tahap (reverse_auction), md_tahap_module (078), modul tender terdaftar
-- Perubahan:
--   fw_modules        modul reverse-auction (menu mengikuti tender, onmenu=1, setelah tender)
--   fw_actions / hak  data_list, lelang_list|get|konfigurasi|buka|tutup|bid_submit
--                     → developer + tim-pengadaan: semua aksi kecuali `lelang_bid_submit` (khusus penyedia)
--                     → vendor (own-data): data_list, lelang_list, lelang_get, lelang_bid_submit
--                     → executive (baca saja): data_list, lelang_list, lelang_get
--   md_tahap_module   tautan tahap reverse_auction ↔ modul reverse-auction
-- Aksi lelang di modul bidding tidak diubah dan tetap berjalan. Tidak ada tabel baru. Idempoten.
-- Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/177_register_reverse_auction_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_aksi jsonb;
    v_gid text;
    v_cnt int;
    -- Aksi: [action_id, option, action, deskripsi, log, baca(1=executive boleh), vendor(1=vendor boleh)]
    v_list jsonb := $json$[
        ["data_list", "data", "list", "Buka Reverse Auction", 0, 1, 1],
        ["lelang_list", "lelang", "list", "Daftar lelang per paket", 0, 1, 1],
        ["lelang_get", "lelang", "get", "Detail lelang dan leaderboard", 0, 1, 1],
        ["lelang_konfigurasi", "lelang", "konfigurasi", "Atur konfigurasi lelang", 1, 0, 0],
        ["lelang_buka", "lelang", "buka", "Buka lelang", 1, 0, 0],
        ["lelang_tutup", "lelang", "tutup", "Tutup lelang", 1, 0, 0],
        ["lelang_bid_submit", "lelang", "bid_submit", "Kirim bid lelang (penyedia)", 1, 0, 1]
    ]$json$::jsonb;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.lelang_bid', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.lelang_bid tidak ditemukan. Jalankan skrip 074 terlebih dahulu.', v_schema;
    END IF;
    EXECUTE format('SELECT COUNT(*)::int FROM %I.fw_modules WHERE module_id = %L', v_schema, 'tender') INTO v_cnt;
    IF v_cnt = 0 THEN
        RAISE EXCEPTION 'Modul tender belum terdaftar (dipakai sebagai acuan menu).';
    END IF;

    -- ── Modul: menu mengikuti tender ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'reverse-auction', 'ReverseAuction', 'Reverse Auction',
               'Atur dan jalankan lelang harga turun, pantau leaderboard, atau kirim bid Anda.',
               m.menu, 'ti ti-hammer', 1, 1, COALESCE(m.onview, 'tabpanel'), COALESCE(m.sort_order, 14) + 1,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'tender'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema, v_schema);

    -- ── Aksi ──
    FOR v_aksi IN SELECT * FROM jsonb_array_elements(v_list)
    LOOP
        EXECUTE format($sql$
            INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            VALUES ('reverse-auction', %L, %L, %L, %L, %s, NOW(), NOW())
            ON CONFLICT (module_id, action_id) DO UPDATE
            SET "option" = EXCLUDED."option", action = EXCLUDED.action,
                description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
        $sql$, v_schema, v_aksi->>0, v_aksi->>1, v_aksi->>2, v_aksi->>3, v_aksi->>4);
    END LOOP;

    -- ── developer + tim-pengadaan: modul + semua aksi kecuali bid (khusus penyedia) ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'reverse-auction', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'reverse-auction')
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'reverse-auction' AND a.action_id <> 'lelang_bid_submit'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- ── vendor (own-data) dan executive (baca saja): modul + aksi bertanda ──
    FOREACH v_gid IN ARRAY ARRAY['vendor', 'executive']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'reverse-auction', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'reverse-auction')
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        FOR v_aksi IN SELECT * FROM jsonb_array_elements(v_list)
        LOOP
            IF (v_gid = 'vendor' AND (v_aksi->>6)::int = 1) OR (v_gid = 'executive' AND (v_aksi->>5)::int = 1) THEN
                EXECUTE format($sql$
                    INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                    SELECT %2$L, 'reverse-auction', %3$L, NOW(), NOW()
                    WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                    ON CONFLICT (group_id, module_id, action_id) DO NOTHING
                $sql$, v_schema, v_gid, v_aksi->>0);
            END IF;
        END LOOP;
    END LOOP;

    -- ── Tautan tahap ↔ modul (md_tahap_module) ──
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            INSERT INTO %1$I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
            SELECT t.tahap_id, 'reverse-auction', NOW(), NOW()
            FROM %1$I.md_tahap t
            WHERE t.tahap_kode = 'reverse_auction'
              AND NOT EXISTS (SELECT 1 FROM %1$I.md_tahap_module x WHERE x.tahap_id = t.tahap_id AND x.module_id = 'reverse-auction')
        $sql$, v_schema);
    END IF;

    RAISE NOTICE '177: modul reverse-auction terdaftar (schema %).', v_schema;
END $$;
