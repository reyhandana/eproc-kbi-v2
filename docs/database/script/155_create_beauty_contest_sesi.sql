-- =============================================================================
-- 155 — Beauty Contest ala eproc-pid: sesi, kehadiran terverifikasi, berita acara
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 045 (beauty_contest), 153 (modul paket-detail), 154 (pola aanwijzing)
-- Perubahan:
--   beauty_contest_sesi    tabel baru — 1 sesi per paket_tahap (jadwal, metode, tempat, PIC, status)
--   beauty_contest         + kolom presensi (waktu, keterangan, bukti, status, alasan, verifikasi)
--   beauty_contest_berkas  tabel baru — berita acara / materi / notulen
--   fw_modules             modul beauty-contest (menu mengikuti tender, onmenu=1, panel)
--   fw_actions / hak       modul beauty-contest + aksi beauty_contest_* di paket-detail
--                          (developer + tim-pengadaan penuh; executive baca; penyedia belum diberi hak)
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/155_create_beauty_contest_sesi.sql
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

    -- ── beauty_contest_sesi ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.beauty_contest_sesi (
            beauty_contest_sesi_id  uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id               uuid NOT NULL,
            paket_tahap_id          uuid NOT NULL,
            sesi_nomor              varchar(60) NULL,
            sesi_keterangan         text NULL,
            sesi_mulai              timestamptz NULL,
            sesi_selesai            timestamptz NULL,
            sesi_metode             varchar(20) NULL,
            sesi_lokasi             varchar(255) NULL,
            sesi_pic                varchar(150) NULL,
            sesi_pic_wa             varchar(40) NULL,
            sesi_catatan            text NULL,
            sesi_status             varchar(20) NOT NULL DEFAULT 'dijadwalkan',
            created_by              varchar(50) NULL,
            updated_by              varchar(50) NULL,
            created_at              timestamptz NULL DEFAULT now(),
            updated_at              timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_beauty_contest_sesi PRIMARY KEY (beauty_contest_sesi_id),
            CONSTRAINT uq_beauty_contest_sesi_tahap UNIQUE (paket_tahap_id),
            CONSTRAINT fk_beauty_contest_sesi_tahap FOREIGN KEY (paket_tahap_id)
                REFERENCES %1$I.paket_tahap (paket_tahap_id) ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_bc_sesi_tenant ON %1$I.beauty_contest_sesi (tenant_id)', v_schema);

    -- ── beauty_contest: kolom presensi ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.beauty_contest
            ADD COLUMN IF NOT EXISTS beauty_contest_presensi_waktu timestamptz NULL,
            ADD COLUMN IF NOT EXISTS beauty_contest_presensi_keterangan text NULL,
            ADD COLUMN IF NOT EXISTS beauty_contest_presensi_bukti_url text NULL,
            ADD COLUMN IF NOT EXISTS beauty_contest_presensi_status varchar(20) NOT NULL DEFAULT 'menunggu',
            ADD COLUMN IF NOT EXISTS beauty_contest_presensi_alasan text NULL,
            ADD COLUMN IF NOT EXISTS beauty_contest_diverifikasi_oleh varchar(50) NULL,
            ADD COLUMN IF NOT EXISTS beauty_contest_diverifikasi_pada timestamptz NULL
    $sql$, v_schema);

    -- ── beauty_contest_berkas ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.beauty_contest_berkas (
            beauty_contest_berkas_id uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id                uuid NOT NULL,
            beauty_contest_sesi_id   uuid NOT NULL,
            berkas_jenis             varchar(20) NOT NULL DEFAULT 'lainnya',
            berkas_nama              varchar(255) NOT NULL,
            berkas_url               text NOT NULL,
            created_by               varchar(50) NULL,
            updated_by               varchar(50) NULL,
            created_at               timestamptz NULL DEFAULT now(),
            updated_at               timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_beauty_contest_berkas PRIMARY KEY (beauty_contest_berkas_id),
            CONSTRAINT fk_beauty_contest_berkas_sesi FOREIGN KEY (beauty_contest_sesi_id)
                REFERENCES %1$I.beauty_contest_sesi (beauty_contest_sesi_id) ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_bc_berkas_sesi ON %1$I.beauty_contest_berkas (beauty_contest_sesi_id)', v_schema);

    -- ── Modul beauty-contest (menu mengikuti tender) ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_modules
            (module_id, module, name, description, menu, icon, active, onmenu, onview, sort_order, slug, created_at, updated_at)
        SELECT 'beauty-contest', 'BeautyContest', 'Beauty Contest',
               'Sesi beauty contest per paket: jadwal, kehadiran penyedia terverifikasi, skor, dan berita acara.',
               m.menu, 'ti ti-briefcase', 1, 1, 'panel', COALESCE(m.sort_order, 20) + 1,
               md5(random()::text || clock_timestamp()::text), NOW(), NOW()
        FROM %1$I.fw_modules m WHERE m.module_id = 'tender'
        ON CONFLICT (module_id) DO NOTHING
    $sql$, v_schema);

    -- ── Aksi modul beauty-contest ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('beauty-contest', 'data_list', 'data', 'list', 'Buka modul beauty contest', 0, NOW(), NOW()),
            ('beauty-contest', 'sesi_list', 'sesi', 'list', 'Daftar sesi beauty contest', 0, NOW(), NOW()),
            ('beauty-contest', 'sesi_get', 'sesi', 'get', 'Detail sesi beauty contest', 0, NOW(), NOW()),
            ('beauty-contest', 'sesi_upsert', 'sesi', 'upsert', 'Buat/ubah jadwal sesi', 1, NOW(), NOW()),
            ('beauty-contest', 'presensi_set', 'presensi', 'set', 'Kirim kehadiran penyedia', 1, NOW(), NOW()),
            ('beauty-contest', 'presensi_verifikasi', 'presensi', 'verifikasi', 'Verifikasi kehadiran penyedia', 1, NOW(), NOW()),
            ('beauty-contest', 'skor_set', 'skor', 'set', 'Isi skor penyedia', 1, NOW(), NOW()),
            ('beauty-contest', 'berkas_upload', 'berkas', 'upload', 'Unggah berkas sesi', 1, NOW(), NOW()),
            ('beauty-contest', 'berkas_delete', 'berkas', 'delete', 'Hapus berkas sesi', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- ── Aksi panel di paket-detail ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-detail', 'beauty_contest_get', 'beauty_contest', 'get', 'Detail sesi beauty contest', 0, NOW(), NOW()),
            ('paket-detail', 'beauty_contest_upsert', 'beauty_contest', 'upsert', 'Buat/ubah jadwal sesi beauty contest', 1, NOW(), NOW()),
            ('paket-detail', 'beauty_contest_presensi_set', 'beauty_contest', 'presensi_set', 'Kirim kehadiran beauty contest', 1, NOW(), NOW()),
            ('paket-detail', 'beauty_contest_presensi_verifikasi', 'beauty_contest', 'presensi_verifikasi', 'Verifikasi kehadiran beauty contest', 1, NOW(), NOW()),
            ('paket-detail', 'beauty_contest_skor_set', 'beauty_contest', 'skor_set', 'Isi skor beauty contest', 1, NOW(), NOW()),
            ('paket-detail', 'beauty_contest_berkas_upload', 'beauty_contest', 'berkas_upload', 'Unggah berkas beauty contest', 1, NOW(), NOW()),
            ('paket-detail', 'beauty_contest_berkas_delete', 'beauty_contest', 'berkas_delete', 'Hapus berkas beauty contest', 1, NOW(), NOW())
        ON CONFLICT (module_id, action_id) DO UPDATE
        SET "option" = EXCLUDED."option", action = EXCLUDED.action,
            description = EXCLUDED.description, log = EXCLUDED.log, updated_at = NOW()
    $sql$, v_schema);

    -- developer + tim-pengadaan: modul beauty-contest + semua aksi baru (dua modul).
    FOREACH v_gid IN ARRAY ARRAY['developer', 'tim-pengadaan']
    LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
            SELECT %2$L, 'beauty-contest', NOW(), NOW()
            WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id) DO NOTHING
        $sql$, v_schema, v_gid);
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
            SELECT %2$L, a.module_id, a.action_id, NOW(), NOW()
            FROM %1$I.fw_actions a
            WHERE (a.module_id = 'beauty-contest' OR (a.module_id = 'paket-detail' AND a.action_id LIKE 'beauty\_contest\_%%'))
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- executive: baca saja.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_modules (group_id, module_id, created_at, updated_at)
        SELECT 'executive', 'beauty-contest', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id) DO NOTHING
    $sql$, v_schema);
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', a.module_id, a.action_id, NOW(), NOW()
        FROM %1$I.fw_actions a
        WHERE ((a.module_id = 'beauty-contest' AND a.action_id IN ('data_list', 'sesi_list', 'sesi_get'))
            OR (a.module_id = 'paket-detail' AND a.action_id = 'beauty_contest_get'))
          AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '155: beauty contest sesi + modul beauty-contest terdaftar (schema %).', v_schema;
END $$;
