-- =============================================================================
-- 154 — Aanwijzing lengkap: jadwal & acara, presensi terverifikasi, forum final, berkas
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: 045 (tabel aanwijzing*), 153 (modul paket-detail)
-- Perubahan:
--   aanwijzing            + keterangan, mulai/selesai, metode, pic, pic_wa, catatan, nomor, status
--   aanwijzing_presensi   + waktu, keterangan, bukti_url, status, alasan, diverifikasi_oleh/pada
--   aanwijzing_tanya_jawab+ dijawab_oleh/pada, final, final_pertanyaan, final_jawaban
--   aanwijzing_berkas     tabel baru (berita acara, materi, notulen, lainnya)
--   fw_actions/hak        aksi baru modul paket-detail (developer + tim-pengadaan penuh;
--                         executive: baca). Penyedia belum diberi hak di modul ini:
--                         ringkasan tahap memuat data penyedia lain (butuh pembatasan own-data dulu).
-- Idempoten. Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/154_alter_aanwijzing_lengkap.sql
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

    -- ── aanwijzing ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.aanwijzing
            ADD COLUMN IF NOT EXISTS aanwijzing_nomor varchar(60) NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_keterangan text NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_mulai timestamptz NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_selesai timestamptz NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_metode varchar(20) NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_pic varchar(150) NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_pic_wa varchar(40) NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_catatan text NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_status varchar(20) NOT NULL DEFAULT 'dijadwalkan'
    $sql$, v_schema);
    -- Jadwal lama → waktu mulai.
    EXECUTE format($sql$
        UPDATE %1$I.aanwijzing SET aanwijzing_mulai = aanwijzing_jadwal
        WHERE aanwijzing_mulai IS NULL AND aanwijzing_jadwal IS NOT NULL
    $sql$, v_schema);

    -- ── aanwijzing_presensi ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.aanwijzing_presensi
            ADD COLUMN IF NOT EXISTS aanwijzing_presensi_waktu timestamptz NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_presensi_keterangan text NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_presensi_bukti_url text NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_presensi_status varchar(20) NOT NULL DEFAULT 'menunggu',
            ADD COLUMN IF NOT EXISTS aanwijzing_presensi_alasan text NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_presensi_diverifikasi_oleh varchar(50) NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_presensi_diverifikasi_pada timestamptz NULL
    $sql$, v_schema);
    -- Data lama: yang hadir dianggap terverifikasi hadir.
    EXECUTE format($sql$
        UPDATE %1$I.aanwijzing_presensi SET aanwijzing_presensi_status = 'hadir'
        WHERE aanwijzing_presensi_hadir = true AND aanwijzing_presensi_status = 'menunggu'
          AND aanwijzing_presensi_diverifikasi_pada IS NULL AND aanwijzing_presensi_keterangan IS NULL
    $sql$, v_schema);

    -- ── aanwijzing_tanya_jawab ──
    EXECUTE format($sql$
        ALTER TABLE %1$I.aanwijzing_tanya_jawab
            ADD COLUMN IF NOT EXISTS aanwijzing_dijawab_oleh varchar(50) NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_dijawab_pada timestamptz NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_final boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS aanwijzing_final_pertanyaan text NULL,
            ADD COLUMN IF NOT EXISTS aanwijzing_final_jawaban text NULL
    $sql$, v_schema);

    -- ── aanwijzing_berkas ──
    EXECUTE format($sql$
        CREATE TABLE IF NOT EXISTS %1$I.aanwijzing_berkas (
            aanwijzing_berkas_id   uuid NOT NULL DEFAULT gen_random_uuid(),
            tenant_id              uuid NOT NULL,
            aanwijzing_id          uuid NOT NULL,
            aanwijzing_berkas_jenis varchar(20) NOT NULL DEFAULT 'lainnya',
            aanwijzing_berkas_nama varchar(255) NOT NULL,
            aanwijzing_berkas_url  text NOT NULL,
            created_by             varchar(50) NULL,
            updated_by             varchar(50) NULL,
            created_at             timestamptz NULL DEFAULT now(),
            updated_at             timestamptz NULL DEFAULT now(),
            CONSTRAINT pk_aanwijzing_berkas PRIMARY KEY (aanwijzing_berkas_id),
            CONSTRAINT fk_aanwijzing_berkas_aanwijzing FOREIGN KEY (aanwijzing_id)
                REFERENCES %1$I.aanwijzing (aanwijzing_id) ON DELETE CASCADE
        )
    $sql$, v_schema);
    EXECUTE format('CREATE INDEX IF NOT EXISTS ix_aanwijzing_berkas_aanwijzing ON %1$I.aanwijzing_berkas (aanwijzing_id)', v_schema);

    -- ── Aksi RBAC modul paket-detail ──
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
        VALUES
            ('paket-detail', 'aanwijzing_get', 'aanwijzing', 'get', 'Detail aanwijzing (jadwal, hadir, forum, finalisasi, berkas)', 0, NOW(), NOW()),
            ('paket-detail', 'aanwijzing_upsert', 'aanwijzing', 'upsert', 'Buat/ubah jadwal & acara aanwijzing', 1, NOW(), NOW()),
            ('paket-detail', 'aanwijzing_presensi_set', 'aanwijzing', 'presensi_set', 'Kirim kehadiran aanwijzing (penyedia)', 1, NOW(), NOW()),
            ('paket-detail', 'aanwijzing_presensi_verifikasi', 'aanwijzing', 'presensi_verifikasi', 'Verifikasi kehadiran penyedia', 1, NOW(), NOW()),
            ('paket-detail', 'aanwijzing_tanya_insert', 'aanwijzing', 'tanya_insert', 'Ajukan pertanyaan aanwijzing', 1, NOW(), NOW()),
            ('paket-detail', 'aanwijzing_jawab', 'aanwijzing', 'jawab', 'Jawab pertanyaan aanwijzing', 1, NOW(), NOW()),
            ('paket-detail', 'aanwijzing_finalisasi_set', 'aanwijzing', 'finalisasi_set', 'Ubah finalisasi tanya jawab', 1, NOW(), NOW()),
            ('paket-detail', 'aanwijzing_berkas_upload', 'aanwijzing', 'berkas_upload', 'Unggah berkas aanwijzing', 1, NOW(), NOW()),
            ('paket-detail', 'aanwijzing_berkas_delete', 'aanwijzing', 'berkas_delete', 'Hapus berkas aanwijzing', 1, NOW(), NOW())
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
            WHERE a.module_id = 'paket-detail' AND a.action_id LIKE 'aanwijzing\_%%'
              AND EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
            ON CONFLICT (group_id, module_id, action_id) DO NOTHING
        $sql$, v_schema, v_gid);
    END LOOP;

    -- executive: baca saja.
    EXECUTE format($sql$
        INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
        SELECT 'executive', 'paket-detail', 'aanwijzing_get', NOW(), NOW()
        WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = 'executive')
        ON CONFLICT (group_id, module_id, action_id) DO NOTHING
    $sql$, v_schema);

    RAISE NOTICE '154: aanwijzing lengkap + aksi paket-detail terdaftar (schema %).', v_schema;
END $$;
