-- =============================================================================
-- 160 — Masa sanggah: dokumen sanggah + data keputusan (acuan eproc-pid BiddingSanggahAdd/EvaluasiSanggah)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 049 (sanggah), 153 (modul paket-detail)
-- Perubahan:
--   sanggah           + sanggah_diputuskan_oleh/pada
--   sanggah_dokumen   tabel baru — dokumen sanggah (jenis, nama, nomor, tanggal, berkas)
--   fw_actions / hak  aksi sanggah_* di paket-detail
--                     (developer + tim-pengadaan penuh; executive baca; penyedia tanpa hak)
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/160_alter_sanggah_dokumen.sql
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
        ALTER TABLE %1$I.sanggah
            ADD COLUMN IF NOT EXISTS sanggah_diputuskan_oleh varchar(50) NULL,
            ADD COLUMN IF NOT EXISTS sanggah_diputuskan_pada timestamptz NULL
    $sql$, v_schema);

    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.sanggah_dokumen (
            sanggah_dokumen_id uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id          uuid NOT NULL,
            sanggah_id         uuid NOT NULL,
            dokumen_jenis      varchar(100) NOT NULL,
            dokumen_nama       varchar(255) NULL,
            dokumen_nomor      varchar(100) NULL,
            dokumen_tanggal    timestamptz NULL,
            dokumen_url        text NOT NULL,
            created_by         varchar(50) NULL,
            created_at         timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_sanggah_dokumen PRIMARY KEY (sanggah_dokumen_id),
            CONSTRAINT fk_sanggah_dokumen_sanggah FOREIGN KEY (sanggah_id)
                REFERENCES %1$I.sanggah (sanggah_id) ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_sanggah_dokumen_sanggah ON %1$I.sanggah_dokumen (sanggah_id)', v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-detail', 'sanggah_get', 'sanggah', 'get', 'Daftar sanggah paket', 0, NOW(), NOW()),
            ('paket-detail', 'sanggah_detail', 'sanggah', 'detail', 'Detail satu sanggah', 0, NOW(), NOW()),
            ('paket-detail', 'sanggah_catat', 'sanggah', 'catat', 'Catat sanggah atas nama penyedia', 1, NOW(), NOW()),
            ('paket-detail', 'sanggah_dokumen_upload', 'sanggah', 'dokumen_upload', 'Unggah dokumen sanggah', 1, NOW(), NOW()),
            ('paket-detail', 'sanggah_dokumen_delete', 'sanggah', 'dokumen_delete', 'Hapus dokumen sanggah', 1, NOW(), NOW()),
            ('paket-detail', 'sanggah_putuskan', 'sanggah', 'putuskan', 'Putuskan sanggah', 1, NOW(), NOW())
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
            WHERE a.module_id = 'paket-detail' AND a.action_id LIKE 'sanggah\_%%'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', 'paket-detail', a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'paket-detail' AND a.action_id IN ('sanggah_get', 'sanggah_detail')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '160: dokumen sanggah + aksi paket-detail terdaftar (schema %).', v_schema;
END $$;
