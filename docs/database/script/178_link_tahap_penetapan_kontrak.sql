-- =============================================================================
-- 178 — Tautan tahap ↔ modul untuk tahap yang dilayani modul lama (md_tahap_module)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: md_tahap + md_tahap_module (078), modul tujuan terdaftar di fw_modules
-- Perubahan (hanya baris md_tahap_module; tidak ada modul/aksi/hak baru):
--   penetapan_pemenang → penetapan
--   po_spk, kontrak, agreement, bast, kick_off → kontrak
--   e_bidding → bidding
--   undangan → tender
-- Dengan tautan ini panel tahap di detail paket memuat tombol "Buka {modul}" dari data master
-- (Master Tahap), bukan lagi hanya dari peta bawaan di kode. Idempoten; baris dilewati bila
-- tahap atau modul tujuan belum ada.
-- Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/178_link_tahap_penetapan_kontrak.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_pair text[];
    v_n int := 0;
    v_ins int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.md_tahap_module', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_tahap_module tidak ditemukan. Jalankan skrip 078 terlebih dahulu.', v_schema;
    END IF;

    FOREACH v_pair SLICE 1 IN ARRAY ARRAY[
        ARRAY['penetapan_pemenang', 'penetapan'],
        ARRAY['po_spk', 'kontrak'],
        ARRAY['kontrak', 'kontrak'],
        ARRAY['agreement', 'kontrak'],
        ARRAY['bast', 'kontrak'],
        ARRAY['kick_off', 'kontrak'],
        ARRAY['e_bidding', 'bidding'],
        ARRAY['undangan', 'tender']
    ]
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.md_tahap_module (tahap_id, module_id, created_at, updated_at)
            SELECT t.tahap_id, %3$L, NOW(), NOW()
            FROM %1$I.md_tahap t
            WHERE t.tahap_kode = %2$L
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules m WHERE m.module_id = %3$L)
              AND NOT EXISTS (SELECT 1 FROM %1$I.md_tahap_module x WHERE x.tahap_id = t.tahap_id AND x.module_id = %3$L)
        $sql$, v_schema, v_pair[1], v_pair[2]);
        GET DIAGNOSTICS v_ins = ROW_COUNT;
        v_n := v_n + v_ins;
    END LOOP;

    RAISE NOTICE '178: % tautan tahap-modul ditambahkan (schema %).', v_n, v_schema;
END $$;
