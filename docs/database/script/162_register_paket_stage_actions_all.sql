-- =============================================================================
-- 162 — Tahap pengadaan di dalam modul paket (selaras dok. 05-Stage-Module-Architecture)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: modul paket (043/044), master tahap md_tahap (termasuk seed 145)
-- Isi      : - aksi paket_proses_get, paket_tahap_get (layar Proses Paket, pengganti modul paket-detail)
--            - stage_{kode}_{open|submit|close|summary} di modul paket untuk SEMUA md_tahap.tahap_kode
-- Hak      : developer + tim-pengadaan: semua aksi baru
--            executive: baca saja (stage_*_summary + proses_get + tahap_get)
--            pemeriksa-bast: proses_get + tahap_get + stage_bast_* (sudah dimiliki)
--            legal: stage_po_spk_submit|summary + proses_get + tahap_get (kontrak/SPK)
-- Catatan  : operasi di dalam stage_{kode}_submit dibatasi per grup oleh kode tahap (ops).
-- Aman diulang (ON CONFLICT). Penghapusan modul lama ada di 163 (konfirmasi terpisah).
-- Eksekusi manual/dengan konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/162_register_paket_stage_actions_all.sql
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

    -- Aksi layar proses.
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket', 'paket_proses_get', 'paket', 'proses_get', 'Detail proses paket (tahapan + KPI)', 0, NOW(), NOW()),
            ('paket', 'paket_tahap_get', 'paket', 'tahap_get', 'Ringkasan satu tahap', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- Aksi stage untuk semua kode tahap master.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        SELECT 'paket', 'stage_' || t.tahap_kode || '_' || x.act, 'stage', x.act,
               x.label || ' tahap ' || t.tahap_kode, x.log, NOW(), NOW()
        FROM %1$I.md_tahap t
        CROSS JOIN (VALUES ('open', 'Buka', 0), ('close', 'Tutup', 1), ('submit', 'Kirim data', 0), ('summary', 'Ringkasan', 0)) AS x(act, label, log)
        ON CONFLICT (module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- developer + tim-pengadaan: semua aksi modul paket.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'paket'
              AND (a.action_id LIKE 'stage\_%%' OR a.action_id IN ('paket_proses_get', 'paket_tahap_get'))
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- executive: baca saja.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'paket'
          AND (a.action_id LIKE 'stage\_%%\_summary' OR a.action_id IN ('paket_proses_get', 'paket_tahap_get'))
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- pemeriksa-bast: layar proses (baca).
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'pemeriksa-bast', 'paket', a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'paket' AND a.action_id IN ('paket_proses_get', 'paket_tahap_get')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'pemeriksa-bast')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    -- legal: hanya tahap PO/SPK + layar proses (modul paket perlu dibuka agar tab proses termuat).
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'legal', 'paket', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'legal')
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'legal', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'paket'
          AND a.action_id IN ('stage_po_spk_submit', 'stage_po_spk_summary', 'paket_proses_get', 'paket_tahap_get')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'legal')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '162: aksi stage_* semua tahap + proses_get/tahap_get terdaftar di modul paket (schema %).', v_schema;
END $$;
