-- =============================================================================
-- 153 — Registrasi modul paket-detail (Detail Paket Pengadaan: proses per tahap)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: modul paket (043/044), master tahap (md_tahap, termasuk kode seed 145)
-- Modul   : paket-detail (onmenu=0, onview=panel; dibuka dari modul paket sebagai tab per paket)
-- Aksi    : data_list, proses_get, tahap_get, paket_publish + stage_{kode}_{open|close|submit|summary}
--           untuk SEMUA md_tahap.tahap_kode (kode baru dari seed 145 sebelumnya belum punya aksi stage)
-- Hak     : developer + tim-pengadaan penuh; executive + pemeriksa-bast baca (data_list, proses_get, tahap_get)
--           dan pemeriksa-bast mewarisi hak stage_* yang sudah dimiliki di modul paket.
-- Idempoten: ON CONFLICT. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/153_insert_paket_detail_module.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Modul: menu mengikuti modul paket.
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'paket-detail', 'PaketDetail', 'Detail Paket Pengadaan',
               'Proses pengadaan per tahap: pengumuman, aanwijzing, penawaran, evaluasi, negosiasi, penetapan, sanggah, SPK, dan kontrak.',
               m.menu, 'ti ti-route', 1, 0, 'panel', COALESCE(m.sort_order, 14) + 2,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'paket'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema, v_schema);

    -- Aksi dasar.
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-detail', 'data_list', 'data', 'list', 'Buka detail paket', 0, NOW(), NOW()),
            ('paket-detail', 'proses_get', 'proses', 'get', 'Detail proses paket (tahapan + KPI)', 0, NOW(), NOW()),
            ('paket-detail', 'tahap_get', 'tahap', 'get', 'Ringkasan satu tahap', 0, NOW(), NOW()),
            ('paket-detail', 'paket_publish', 'paket', 'publish', 'Umumkan paket', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- Aksi stage untuk semua kode tahap master (open/close/submit/summary).
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        SELECT 'paket-detail', 'stage_' || t.tahap_kode || '_' || x.act, 'stage', x.act,
               x.label || ' tahap ' || t.tahap_kode, x.log, NOW(), NOW()
        FROM %1$I.md_tahap t
        CROSS JOIN (VALUES ('open', 'Buka', 0), ('close', 'Tutup', 1), ('submit', 'Kirim data', 0), ('summary', 'Ringkasan', 0)) AS x(act, label, log)
        ON CONFLICT (module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- developer + tim-pengadaan: modul + semua aksi.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'paket-detail', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'paket-detail' AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- executive + pemeriksa-bast: baca saja.
    FOREACH v_gid IN ARRAY ARRAY['executive', 'pemeriksa-bast']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'paket-detail', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, 'paket-detail', a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'paket-detail' AND a.action_id IN ('data_list', 'proses_get', 'tahap_get')
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- pemeriksa-bast mewarisi hak stage_* yang dimiliki di modul paket.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT g.group_id, 'paket-detail', g.action_id, NOW(), NOW()
        FROM %1$I.fw_group_has_actions g
        WHERE g.module_id = 'paket' AND g.group_id = 'pemeriksa-bast' AND g.action_id LIKE 'stage\_%%'
          AND EXISTS (SELECT 1 FROM %1$I.fw_actions a WHERE a.module_id = 'paket-detail' AND a.action_id = g.action_id)
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '153: modul paket-detail + aksi stage terdaftar (schema %).', v_schema;
END $$;
