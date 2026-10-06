-- =============================================================================
-- 161 — Detail PO/SPK di Detail Paket: nama/keterangan dokumen SPK + aksi (acuan eproc-pid tahap contract)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 053 (kontrak, kontrak_versi, po_spk), 153 (modul paket-detail)
-- Perubahan:
--   kontrak_versi      + kontrak_versi_nama, kontrak_versi_ket
--   fw_actions / hak   aksi spk_* di paket-detail (developer + tim-pengadaan + legal penuh;
--                      executive baca; penyedia tanpa hak)
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/161_alter_kontrak_spk_detail.sql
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

    EXECUTE format($sql$
        ALTER TABLE %1$I.kontrak_versi
            ADD COLUMN IF NOT EXISTS kontrak_versi_nama varchar(255) NULL,
            ADD COLUMN IF NOT EXISTS kontrak_versi_ket text NULL
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-detail', 'spk_get', 'spk', 'get', 'Detail PO/SPK paket', 0, NOW(), NOW()),
            ('paket-detail', 'spk_kontrak_buat', 'spk', 'kontrak_buat', 'Buat kontrak dari penetapan pemenang', 1, NOW(), NOW()),
            ('paket-detail', 'spk_kontrak_ubah', 'spk', 'kontrak_ubah', 'Ubah data kontrak', 1, NOW(), NOW()),
            ('paket-detail', 'spk_simpan', 'spk', 'simpan', 'Simpan PO/SPK dan termin', 1, NOW(), NOW()),
            ('paket-detail', 'spk_dokumen_upload', 'spk', 'dokumen_upload', 'Unggah dokumen SPK', 1, NOW(), NOW()),
            ('paket-detail', 'spk_dokumen_delete', 'spk', 'dokumen_delete', 'Hapus dokumen SPK', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- developer + tim-pengadaan + legal: semua aksi SPK (legal hanya bila grup ada).
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan', 'legal']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'paket-detail', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
              AND %2$L = 'legal'
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'paket-detail' AND a.action_id LIKE 'spk\_%%'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', 'paket-detail', 'spk_get', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '161: detail PO/SPK + aksi paket-detail terdaftar (schema %).', v_schema;
END $$;
