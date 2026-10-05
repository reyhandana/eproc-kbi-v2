-- =============================================================================
-- 156 — Pemasukan SPH: pemeriksaan penawaran per penyedia, rincian harga, verifikasi dokumen
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 047 (bidding_*), 143 (paket_item), 153 (modul paket-detail)
-- Perubahan:
--   penawaran_pemeriksaan        tabel baru — status pemeriksaan per (paket_tahap, vendor)
--   penawaran_rincian            tabel baru — rincian harga per item per submission
--   bidding_submission_dokumen   + kolom verifikasi dokumen
--   fw_modules                   modul penawaran-harga (menu mengikuti bidding, onmenu=1, panel)
--   fw_actions / hak             modul penawaran-harga + aksi penawaran_* di paket-detail
--                                (developer + tim-pengadaan penuh; executive baca; penyedia tanpa hak)
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/156_create_penawaran_pemeriksaan.sql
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

    -- ── penawaran_pemeriksaan ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.penawaran_pemeriksaan (
            penawaran_pemeriksaan_id uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                uuid NOT NULL,
            paket_tahap_id           uuid NOT NULL,
            vendor_id                uuid NOT NULL,
            pemeriksaan_status       varchar(20) NOT NULL DEFAULT 'menunggu',
            pemeriksaan_alasan       text NULL,
            pemeriksaan_catatan      text NULL,
            diperiksa_oleh           varchar(50) NULL,
            diperiksa_pada           timestamptz NULL,
            created_by               varchar(50) NULL,
            updated_by               varchar(50) NULL,
            created_at               timestamptz NULL DEFAULT now(),
            updated_at               timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_penawaran_pemeriksaan PRIMARY KEY (penawaran_pemeriksaan_id),
            CONSTRAINT uq_penawaran_pemeriksaan UNIQUE (paket_tahap_id, vendor_id),
            CONSTRAINT fk_penawaran_pemeriksaan_tahap FOREIGN KEY (paket_tahap_id)
                REFERENCES %1$I.paket_tahap (paket_tahap_id) ON DELETE CASCADE,
            CONSTRAINT fk_penawaran_pemeriksaan_vendor FOREIGN KEY (vendor_id)
                REFERENCES %1$I.vendor (vendor_id) ON DELETE CASCADE,
            CONSTRAINT chk_penawaran_pemeriksaan_status CHECK (pemeriksaan_status IN ('menunggu', 'lengkap', 'tidak_lengkap', 'revisi'))
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_penawaran_pemeriksaan_tenant ON %1$I.penawaran_pemeriksaan (tenant_id)', v_schema);

    -- ── penawaran_rincian ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.penawaran_rincian (
            penawaran_rincian_id  uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id             uuid NOT NULL,
            bidding_submission_id uuid NOT NULL,
            paket_item_id         uuid NULL,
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
            CONSTRAINT pk_penawaran_rincian PRIMARY KEY (penawaran_rincian_id),
            CONSTRAINT fk_penawaran_rincian_submission FOREIGN KEY (bidding_submission_id)
                REFERENCES %1$I.bidding_submission (bidding_submission_id) ON DELETE CASCADE,
            CONSTRAINT chk_penawaran_rincian_nonneg CHECK (rincian_qty >= 0 AND rincian_harga_satuan >= 0)
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_penawaran_rincian_submission ON %1$I.penawaran_rincian (bidding_submission_id)', v_schema);

    -- ── bidding_submission_dokumen: verifikasi ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.bidding_submission_dokumen
            ADD COLUMN IF NOT EXISTS verifikasi_status varchar(20) NOT NULL DEFAULT 'menunggu',
            ADD COLUMN IF NOT EXISTS verifikasi_alasan text NULL,
            ADD COLUMN IF NOT EXISTS verifikasi_oleh varchar(50) NULL,
            ADD COLUMN IF NOT EXISTS verifikasi_pada timestamptz NULL
    $sql$, v_schema);

    -- ── Modul penawaran-harga (menu mengikuti bidding) ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'penawaran-harga', 'PenawaranHarga', 'Pemasukan SPH',
               'Pemeriksaan surat penawaran harga per penyedia: verifikasi dokumen, rincian harga, dan keputusan kelengkapan.',
               m.menu, 'ti ti-briefcase', 1, 1, 'panel', COALESCE(m.sort_order, 21) + 1,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %1$I.fw_modules m WHERE m.module_id = 'bidding'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema);

    -- ── Aksi modul penawaran-harga ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('penawaran-harga', 'data_list', 'data', 'list', 'Buka modul pemasukan SPH', 0, NOW(), NOW()),
            ('penawaran-harga', 'tahap_list', 'tahap', 'list', 'Daftar tahap pemasukan SPH', 0, NOW(), NOW()),
            ('penawaran-harga', 'tahap_get', 'tahap', 'get', 'Detail tahap pemasukan SPH', 0, NOW(), NOW()),
            ('penawaran-harga', 'submission_buka', 'submission', 'buka', 'Buka (unseal) penawaran setelah ronde ditutup', 1, NOW(), NOW()),
            ('penawaran-harga', 'periksa_get', 'periksa', 'get', 'Detail pemeriksaan satu penyedia', 0, NOW(), NOW()),
            ('penawaran-harga', 'dokumen_verifikasi', 'dokumen', 'verifikasi', 'Verifikasi dokumen penawaran', 1, NOW(), NOW()),
            ('penawaran-harga', 'rincian_set', 'rincian', 'set', 'Isi rincian harga penyedia', 1, NOW(), NOW()),
            ('penawaran-harga', 'harga_koreksi', 'harga', 'koreksi', 'Koreksi harga dan TKDN penyedia', 1, NOW(), NOW()),
            ('penawaran-harga', 'periksa_set', 'periksa', 'set', 'Putuskan kelengkapan penawaran', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- ── Aksi panel di paket-detail ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-detail', 'penawaran_get', 'penawaran', 'get', 'Detail pemasukan SPH', 0, NOW(), NOW()),
            ('paket-detail', 'penawaran_submission_buka', 'penawaran', 'submission_buka', 'Buka (unseal) penawaran', 1, NOW(), NOW()),
            ('paket-detail', 'penawaran_periksa_get', 'penawaran', 'periksa_get', 'Detail pemeriksaan penyedia', 0, NOW(), NOW()),
            ('paket-detail', 'penawaran_dokumen_verifikasi', 'penawaran', 'dokumen_verifikasi', 'Verifikasi dokumen penawaran', 1, NOW(), NOW()),
            ('paket-detail', 'penawaran_rincian_set', 'penawaran', 'rincian_set', 'Isi rincian harga', 1, NOW(), NOW()),
            ('paket-detail', 'penawaran_harga_koreksi', 'penawaran', 'harga_koreksi', 'Koreksi harga dan TKDN', 1, NOW(), NOW()),
            ('paket-detail', 'penawaran_periksa_set', 'penawaran', 'periksa_set', 'Putuskan kelengkapan penawaran', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- developer + tim-pengadaan: modul + semua aksi baru.
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'penawaran-harga', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE (a.module_id = 'penawaran-harga' OR (a.module_id = 'paket-detail' AND a.action_id LIKE 'penawaran\_%%'))
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- executive: baca saja.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'executive', 'penawaran-harga', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE ((a.module_id = 'penawaran-harga' AND a.action_id IN ('data_list', 'tahap_list', 'tahap_get', 'periksa_get'))
            OR (a.module_id = 'paket-detail' AND a.action_id IN ('penawaran_get', 'penawaran_periksa_get')))
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '156: pemeriksaan SPH + modul penawaran-harga terdaftar (schema %).', v_schema;
END $$;
