-- =============================================================================
-- 169 — Aksi "gerbang" dispatcher untuk stage (paket) dan tahap penyedia (paket-pekerjaan)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 162 (stage_{kode}_*), 165–166 (tahap_{kode}_*)
-- Latar belakang: dispatcher POST /api/m/{modul}/{option}/{action} memeriksa RBAC `{option}_{action}`
--   SEBELUM handler berjalan. Rute stage/{open|submit|close|summary} → stage_open|submit|close|summary dan
--   tahap/{get|act} → tahap_get|tahap_act belum terdaftar, sehingga semua panel tahap menampilkan "Akses ditolak"
--   walau hak granular per tahap (stage_{kode}_*, tahap_{kode}_*) sudah ada.
-- Isi : - paket           : stage_open, stage_submit, stage_close, stage_summary
--       - paket-pekerjaan : tahap_get, tahap_act
--   Hak digerbangkan mengikuti grup yang sudah memegang minimal satu hak granular sejenis; pembatasan per kode tahap
--   tetap dicek di handler (`stage_{kode}_*` / `tahap_{kode}_*`).
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/169_register_aksi_gerbang_stage_tahap.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;

    -- Aksi gerbang.
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket', 'stage_open', 'stage', 'open', 'Gerbang buka tahap (hak per tahap: stage_{kode}_open)', 0, NOW(), NOW()),
            ('paket', 'stage_submit', 'stage', 'submit', 'Gerbang kirim data tahap (hak per tahap: stage_{kode}_submit)', 0, NOW(), NOW()),
            ('paket', 'stage_close', 'stage', 'close', 'Gerbang tutup tahap (hak per tahap: stage_{kode}_close)', 1, NOW(), NOW()),
            ('paket', 'stage_summary', 'stage', 'summary', 'Gerbang lihat tahap (hak per tahap: stage_{kode}_summary)', 0, NOW(), NOW()),
            ('paket-pekerjaan', 'tahap_get', 'tahap', 'get', 'Gerbang lihat tahap penyedia (hak per tahap: tahap_{kode}_get)', 0, NOW(), NOW()),
            ('paket-pekerjaan', 'tahap_act', 'tahap', 'act', 'Gerbang kirim data tahap penyedia (hak per tahap: tahap_{kode}_act)', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action, description = EXCLUDED.description, updated_at = NOW()
    $sql$, v_schema);

    -- Hak gerbang untuk grup yang sudah memegang hak granular sejenis.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT DISTINCT g.group_id, g.module_id,
               CASE WHEN g.action_id LIKE 'stage\_%%\_open' THEN 'stage_open'
                    WHEN g.action_id LIKE 'stage\_%%\_submit' THEN 'stage_submit'
                    WHEN g.action_id LIKE 'stage\_%%\_close' THEN 'stage_close'
                    WHEN g.action_id LIKE 'stage\_%%\_summary' THEN 'stage_summary'
                    WHEN g.action_id LIKE 'tahap\_%%\_get' THEN 'tahap_get'
                    WHEN g.action_id LIKE 'tahap\_%%\_act' THEN 'tahap_act' END,
               NOW(), NOW()
        FROM %1$I.fw_group_has_actions g
        WHERE (g.module_id = 'paket' AND g.action_id ~ '^stage_.+_(open|submit|close|summary)$' AND g.action_id NOT IN ('stage_open', 'stage_submit', 'stage_close', 'stage_summary'))
           OR (g.module_id = 'paket-pekerjaan' AND g.action_id ~ '^tahap_.+_(get|act)$' AND g.action_id NOT IN ('tahap_get', 'tahap_act'))
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '169: aksi gerbang stage_*/tahap_* terdaftar dan diberikan sesuai hak granular (schema %).', v_schema;
END $$;
