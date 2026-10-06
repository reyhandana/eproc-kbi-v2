-- =============================================================================
-- 158 — Detail negosiasi per penyedia (acuan eproc-pid EventPresensiView)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 049 (negosiasi), 153 (modul paket-detail)
-- Perubahan:
--   negosiasi            + tanggal BA, status penyedia, pajak, kontrak harga satuan, jangka waktu,
--                          garansi, lingkup pekerjaan, tata cara pembayaran, korespondensi
--   negosiasi_rincian    tabel baru — rincian harga "after" per negosiasi
--   fw_actions / hak     aksi nego_* di paket-detail
--                        (developer + tim-pengadaan penuh; executive baca; penyedia tanpa hak)
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/158_alter_negosiasi_detail.sql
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

    -- ── negosiasi: kolom detail ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.negosiasi
            ADD COLUMN IF NOT EXISTS negosiasi_tanggal_ba timestamptz NULL,
            ADD COLUMN IF NOT EXISTS negosiasi_status varchar(20) NOT NULL DEFAULT 'menunggu',
            ADD COLUMN IF NOT EXISTS pajak_tipe smallint NULL,
            ADD COLUMN IF NOT EXISTS kontrak_harga_satuan boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS kontrak_harga_satuan_ket text NULL,
            ADD COLUMN IF NOT EXISTS jangka_waktu_tipe varchar(30) NULL,
            ADD COLUMN IF NOT EXISTS ikatan_jangka_waktu integer NULL,
            ADD COLUMN IF NOT EXISTS ikatan_jangka_satuan varchar(10) NULL,
            ADD COLUMN IF NOT EXISTS ikatan_jangka_sejak timestamptz NULL,
            ADD COLUMN IF NOT EXISTS jangka_waktu_pekerjaan integer NULL,
            ADD COLUMN IF NOT EXISTS jangka_waktu_hari_tipe varchar(10) NULL,
            ADD COLUMN IF NOT EXISTS garansi_tipe varchar(120) NULL,
            ADD COLUMN IF NOT EXISTS masa_garansi varchar(120) NULL,
            ADD COLUMN IF NOT EXISTS lingkup_pekerjaan text NULL,
            ADD COLUMN IF NOT EXISTS tata_cara_pembayaran text NULL,
            ADD COLUMN IF NOT EXISTS korespondensi_pic varchar(255) NULL,
            ADD COLUMN IF NOT EXISTS korespondensi_vendor varchar(255) NULL
    $sql$, v_schema);

    -- ── negosiasi_rincian ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.negosiasi_rincian (
            negosiasi_rincian_id  uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id             uuid NOT NULL,
            negosiasi_id          uuid NOT NULL,
            rincian_nama          varchar(255) NOT NULL,
            rincian_spesifikasi   text NULL,
            rincian_wilayah       varchar(120) NULL,
            rincian_qty           numeric(18,4) NOT NULL DEFAULT 0,
            rincian_satuan        varchar(64) NULL,
            rincian_harga_satuan  numeric(18,2) NOT NULL DEFAULT 0,
            rincian_subtotal      numeric(18,2) NOT NULL DEFAULT 0,
            rincian_urutan        integer NOT NULL DEFAULT 1,
            created_by            varchar(50) NULL,
            created_at            timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_negosiasi_rincian PRIMARY KEY (negosiasi_rincian_id),
            CONSTRAINT fk_negosiasi_rincian_negosiasi FOREIGN KEY (negosiasi_id)
                REFERENCES %1$I.negosiasi (negosiasi_id) ON DELETE CASCADE,
            CONSTRAINT chk_negosiasi_rincian_nonneg CHECK (rincian_qty >= 0 AND rincian_harga_satuan >= 0)
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_negosiasi_rincian_negosiasi ON %1$I.negosiasi_rincian (negosiasi_id)', v_schema);

    -- ── Aksi panel di paket-detail ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-detail', 'nego_get', 'nego', 'get', 'Daftar peserta negosiasi', 0, NOW(), NOW()),
            ('paket-detail', 'nego_detail', 'nego', 'detail', 'Detail negosiasi satu penyedia', 0, NOW(), NOW()),
            ('paket-detail', 'nego_simpan', 'nego', 'simpan', 'Simpan detail negosiasi', 1, NOW(), NOW()),
            ('paket-detail', 'nego_ba_upload', 'nego', 'ba_upload', 'Unggah berita acara negosiasi', 1, NOW(), NOW()),
            ('paket-detail', 'nego_ba_ajukan', 'nego', 'ba_ajukan', 'Ajukan berita acara negosiasi', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- developer + tim-pengadaan: semua aksi baru.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'paket-detail' AND a.action_id LIKE 'nego\_%%'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- executive: baca saja.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', 'paket-detail', a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE a.module_id = 'paket-detail' AND a.action_id IN ('nego_get', 'nego_detail')
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '158: detail negosiasi + aksi paket-detail terdaftar (schema %).', v_schema;
END $$;
