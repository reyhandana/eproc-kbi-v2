-- =============================================================================
-- 165 — Modul paket-pekerjaan (penyedia: pengumuman tender, Apply, Paket Saya)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 042/143 (paket, paket_persyaratan), 164 (paket_pengumuman), tender_undangan, vendor, vendor_dokumen
-- Perubahan:
--   paket_apply          tabel baru — 1 apply per (paket, vendor): persetujuan pakta integritas + status
--   paket_apply_dokumen  tabel baru — jejak pemenuhan persyaratan saat apply (upload / profil / pernyataan)
--   fw_modules           modul paket-pekerjaan (menu mengikuti tender, onmenu=1)
--   fw_actions / hak     data_list, pengumuman_list|get, apply_get|dokumen_upload|submit, saya_list|get
--                        → developer + vendor (executive & tim-pengadaan tidak diberi)
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/165_create_paket_pekerjaan.sql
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

    -- ── paket_apply ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.paket_apply (
            paket_apply_id          uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               uuid NOT NULL,
            paket_id                uuid NOT NULL,
            vendor_id               uuid NOT NULL,
            tender_undangan_id      uuid NULL,
            paket_apply_status      varchar(20) NOT NULL DEFAULT 'diajukan',
            paket_apply_pakta_versi varchar(20) NOT NULL,
            paket_apply_pakta_pada  timestamptz NOT NULL DEFAULT now(),
            created_by              varchar(50) NULL,
            updated_by              varchar(50) NULL,
            created_at              timestamptz NULL DEFAULT now(),
            updated_at              timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_paket_apply PRIMARY KEY (paket_apply_id),
            CONSTRAINT uq_paket_apply_paket_vendor UNIQUE (paket_id, vendor_id),
            CONSTRAINT chk_paket_apply_status CHECK (paket_apply_status IN ('diajukan', 'dibatalkan')),
            CONSTRAINT fk_paket_apply_paket FOREIGN KEY (paket_id)
                REFERENCES %1$I.paket (paket_id) ON DELETE CASCADE,
            CONSTRAINT fk_paket_apply_vendor FOREIGN KEY (vendor_id)
                REFERENCES %1$I.vendor (vendor_id) ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_paket_apply_tenant_vendor ON %1$I.paket_apply (tenant_id, vendor_id)', v_schema);

    -- ── paket_apply_dokumen ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.paket_apply_dokumen (
            paket_apply_dokumen_id  uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               uuid NOT NULL,
            paket_apply_id          uuid NOT NULL,
            paket_persyaratan_id    uuid NULL,
            persyaratan_nama        varchar(255) NOT NULL,
            dokumen_jenis           varchar(20) NOT NULL,
            dokumen_nama            varchar(255) NULL,
            dokumen_url             text NULL,
            vendor_dokumen_id       uuid NULL,
            dokumen_nomor           varchar(128) NULL,
            dokumen_berlaku_sampai  date NULL,
            created_by              varchar(50) NULL,
            created_at              timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_paket_apply_dokumen PRIMARY KEY (paket_apply_dokumen_id),
            CONSTRAINT chk_paket_apply_dokumen_jenis CHECK (dokumen_jenis IN ('upload', 'profil', 'pernyataan')),
            CONSTRAINT fk_paket_apply_dokumen_apply FOREIGN KEY (paket_apply_id)
                REFERENCES %1$I.paket_apply (paket_apply_id) ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_paket_apply_dokumen_apply ON %1$I.paket_apply_dokumen (paket_apply_id)', v_schema);

    -- ── Modul: menu mengikuti tender ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'paket-pekerjaan', 'PaketPekerjaan', 'Paket Pekerjaan',
               'Lihat pengumuman paket tender, ajukan Apply, dan pantau paket yang Anda ikuti.',
               m.menu, 'ti ti-briefcase', 1, 1, COALESCE(m.onview, 'tabpanel'), COALESCE(m.sort_order, 14) + 1,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %I.fw_modules m WHERE m.module_id = 'tender'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema, v_schema);

    -- ── Aksi ──
    EXECUTE format($sql$
        INSERT INTO %I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-pekerjaan', 'data_list', 'data', 'list', 'Buka Paket Pekerjaan', 0, NOW(), NOW()),
            ('paket-pekerjaan', 'pengumuman_list', 'pengumuman', 'list', 'Daftar pengumuman paket tender', 0, NOW(), NOW()),
            ('paket-pekerjaan', 'pengumuman_get', 'pengumuman', 'get', 'Detail pengumuman paket', 0, NOW(), NOW()),
            ('paket-pekerjaan', 'apply_get', 'apply', 'get', 'Data wizard Apply (persyaratan, dokumen, pakta)', 0, NOW(), NOW()),
            ('paket-pekerjaan', 'apply_dokumen_upload', 'apply', 'dokumen_upload', 'Unggah berkas persyaratan Apply', 0, NOW(), NOW()),
            ('paket-pekerjaan', 'apply_submit', 'apply', 'submit', 'Kirim Apply paket', 1, NOW(), NOW()),
            ('paket-pekerjaan', 'saya_list', 'saya', 'list', 'Daftar paket yang saya ikuti', 0, NOW(), NOW()),
            ('paket-pekerjaan', 'saya_get', 'saya', 'get', 'Detail keikutsertaan paket', 0, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- ── developer + vendor: modul + semua aksi ──
    FOREACH v_gid IN ARRAY ARRAY['developer', 'vendor']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'paket-pekerjaan', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
              AND EXISTS (SELECT 1 FROM %1$I.fw_modules WHERE module_id = 'paket-pekerjaan')
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE a.module_id = 'paket-pekerjaan' AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    RAISE NOTICE '165: paket_apply, paket_apply_dokumen, modul paket-pekerjaan terdaftar (schema %).', v_schema;
END $$;
