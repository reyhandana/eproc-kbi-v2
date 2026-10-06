-- =============================================================================
-- 159 — Detail penetapan pemenang: surat penetapan, penetap, tanggal, pembatalan
--       (acuan eproc-pid tahap final-evaluation)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 051 (penetapan), 153 (modul paket-detail)
-- Perubahan:
--   penetapan          + tanggal, penetap, catatan, nomor/tanggal/berkas SPP, data pembatalan
--   fw_actions / hak   aksi penetapan_* di paket-detail
--                      (developer + tim-pengadaan penuh; executive baca; penyedia tanpa hak)
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/159_alter_penetapan_detail.sql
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
        ALTER TABLE %1$I.penetapan
            ADD COLUMN IF NOT EXISTS penetapan_tanggal timestamptz NULL,
            ADD COLUMN IF NOT EXISTS penetapan_oleh varchar(50) NULL,
            ADD COLUMN IF NOT EXISTS penetapan_catatan text NULL,
            ADD COLUMN IF NOT EXISTS spp_nomor varchar(100) NULL,
            ADD COLUMN IF NOT EXISTS spp_tanggal timestamptz NULL,
            ADD COLUMN IF NOT EXISTS spp_url text NULL,
            ADD COLUMN IF NOT EXISTS penetap_nama varchar(150) NULL,
            ADD COLUMN IF NOT EXISTS penetap_jabatan varchar(150) NULL,
            ADD COLUMN IF NOT EXISTS penetapan_batal_alasan text NULL,
            ADD COLUMN IF NOT EXISTS penetapan_batal_oleh varchar(50) NULL,
            ADD COLUMN IF NOT EXISTS penetapan_batal_pada timestamptz NULL
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-detail', 'penetapan_get', 'penetapan', 'get', 'Detail penetapan pemenang', 0, NOW(), NOW()),
            ('paket-detail', 'penetapan_rekomendasi', 'penetapan', 'rekomendasi', 'Rekomendasikan pemenang dari ranking evaluasi', 1, NOW(), NOW()),
            ('paket-detail', 'penetapan_tetapkan', 'penetapan', 'tetapkan', 'Tetapkan pemenang beserta surat penetapan', 1, NOW(), NOW()),
            ('paket-detail', 'penetapan_spp_upload', 'penetapan', 'spp_upload', 'Unggah surat penetapan pemenang', 1, NOW(), NOW()),
            ('paket-detail', 'penetapan_batal', 'penetapan', 'batal', 'Batalkan penetapan pemenang', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'paket-detail' AND a.action_id LIKE 'penetapan\_%%'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', 'paket-detail', 'penetapan_get', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '159: detail penetapan + aksi paket-detail terdaftar (schema %).', v_schema;
END $$;
