-- =============================================================================
-- 471 — Kode jenis dokumen, tautan ke kelengkapan & persyaratan, seed katalog
--
-- Schema: DB_PG_SCHEMA (apps/api/.env). Idempoten.
--   ./script/run-pg-sql.sh docs/database/script/471_md_jenis_dokumen_kode_dan_seed.sql
--
-- Pengikat = jenis_dokumen_kode (bukan uuid).
-- Kelengkapan berkas dan persyaratan unggah menyimpan kode yang sama.
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(NULLIF(trim(current_setting('app.schema', true)), ''), 'eproc');
    v_mid text;
    v_gid text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    IF to_regclass(format('%I.md_jenis_dokumen', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_jenis_dokumen belum ada. Jalankan skrip 103 terlebih dahulu.', v_schema;
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'md_jenis_dokumen' AND column_name = 'tenant_id'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'md_jenis_dokumen' AND column_name = 'instansi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.md_jenis_dokumen RENAME COLUMN tenant_id TO instansi_id', v_schema);
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'md_jenis_dokumen_flag' AND column_name = 'tenant_id'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = v_schema AND table_name = 'md_jenis_dokumen_flag' AND column_name = 'instansi_id'
    ) THEN
        EXECUTE format('ALTER TABLE %I.md_jenis_dokumen_flag RENAME COLUMN tenant_id TO instansi_id', v_schema);
    END IF;

    EXECUTE format(
        'ALTER TABLE %I.md_jenis_dokumen ADD COLUMN IF NOT EXISTS jenis_dokumen_kode varchar(64) NULL',
        v_schema
    );

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'uk_md_jenis_dokumen_instansi_kode'
           AND conrelid = to_regclass(format('%I.md_jenis_dokumen', v_schema))
    ) THEN
        EXECUTE format(
            'ALTER TABLE %I.md_jenis_dokumen ADD CONSTRAINT uk_md_jenis_dokumen_instansi_kode UNIQUE (instansi_id, jenis_dokumen_kode)',
            v_schema
        );
    END IF;

    IF to_regclass(format('%I.vendor_requirement_type', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'ALTER TABLE %I.vendor_requirement_type ADD COLUMN IF NOT EXISTS jenis_dokumen_kode varchar(64) NULL',
            v_schema
        );
    END IF;
    IF to_regclass(format('%I.tender_requirement_type', v_schema)) IS NOT NULL THEN
        EXECUTE format(
            'ALTER TABLE %I.tender_requirement_type ADD COLUMN IF NOT EXISTS jenis_dokumen_kode varchar(64) NULL',
            v_schema
        );
    END IF;

    -- Baris uji lama.
    EXECUTE format($sql$
        DELETE FROM %1$I.md_jenis_dokumen_flag f
         USING %1$I.md_jenis_dokumen j
         WHERE f.jenis_dokumen_id = j.jenis_dokumen_id
           AND j.jenis_dokumen_nama IN ('asd', 'asda')
    $sql$, v_schema);
    EXECUTE format(
        'DELETE FROM %I.md_jenis_dokumen WHERE jenis_dokumen_nama IN (''asd'', ''asda'')',
        v_schema
    );

    CREATE TEMP TABLE _jenis_seed (
        kode text NOT NULL,
        nama text NOT NULL,
        keterangan text NOT NULL,
        flag text NOT NULL,
        wajib boolean NOT NULL
    ) ON COMMIT DROP;

    INSERT INTO _jenis_seed (kode, nama, keterangan, flag, wajib) VALUES
        ('NIB', 'NIB', 'Nomor Induk Berusaha.', 'kelengkapan-vendor', true),
        ('NIB', 'NIB', 'Nomor Induk Berusaha.', 'persyaratan-tender', true),
        ('KTP_PERSEORANGAN', 'KTP Perseorangan', 'Identitas penyedia orang perseorangan.', 'kelengkapan-vendor', true),
        ('KTP_PENGURUS', 'KTP Pengurus', 'KTP direktur atau pengurus badan usaha.', 'kelengkapan-vendor', false),
        ('NPWP', 'NPWP', 'Salinan NPWP.', 'kelengkapan-vendor', true),
        ('AKTA_PENDIRIAN', 'Akta Pendirian', 'Akta pendirian badan usaha.', 'kelengkapan-vendor', true),
        ('AKTA_PENDIRIAN', 'Akta Pendirian', 'Akta pendirian badan usaha.', 'persyaratan-tender', true),
        ('AKTA_PERUBAHAN', 'Akta Perubahan', 'Akta perubahan anggaran dasar.', 'kelengkapan-vendor', false),
        ('AKTA_PERUBAHAN', 'Akta Perubahan', 'Akta perubahan anggaran dasar.', 'persyaratan-tender', false),
        ('AKTA_AHU', 'Pengesahan/Penerimaan AHU', 'Pengesahan atau penerimaan pemberitahuan AHU.', 'kelengkapan-vendor', false),
        ('AKTA_AHU', 'Pengesahan/Penerimaan AHU', 'Pengesahan atau penerimaan pemberitahuan AHU.', 'persyaratan-tender', false),
        ('IZIN_USAHA', 'Izin Usaha', 'Izin usaha sesuai bidang.', 'kelengkapan-vendor', false),
        ('IZIN_USAHA', 'Izin Usaha', 'Izin usaha sesuai bidang.', 'persyaratan-tender', false),
        ('SBU', 'SBU', 'Sertifikat Badan Usaha.', 'kelengkapan-vendor', false),
        ('SBU', 'SBU', 'Sertifikat Badan Usaha.', 'persyaratan-tender', false),
        ('SIUJK', 'SIUJK', 'Izin jasa konstruksi bila masih dipakai.', 'kelengkapan-vendor', false),
        ('ISO', 'Sertifikat ISO', 'Sertifikat standar mutu yang diminta paket.', 'kelengkapan-vendor', false),
        ('ISO', 'Sertifikat ISO', 'Sertifikat standar mutu yang diminta paket.', 'persyaratan-tender', false),
        ('SERTIFIKAT_KOMPETENSI', 'Sertifikat Kompetensi', 'SKA, SKT, atau sertifikat tenaga ahli.', 'kelengkapan-vendor', false),
        ('SERTIFIKAT_KOMPETENSI', 'Sertifikat Kompetensi', 'SKA, SKT, atau sertifikat tenaga ahli.', 'persyaratan-tender', false),
        ('LAP_PAJAK', 'Laporan Pajak', 'SPT atau bukti lapor pajak.', 'kelengkapan-vendor', false),
        ('LAP_PAJAK', 'Laporan Pajak', 'SPT atau bukti lapor pajak.', 'persyaratan-tender', false),
        ('LAP_KEUANGAN', 'Laporan Keuangan', 'Laporan keuangan penyedia.', 'kelengkapan-vendor', false),
        ('LAP_KEUANGAN', 'Laporan Keuangan', 'Laporan keuangan penyedia.', 'persyaratan-tender', false),
        ('LAP_KEUANGAN_AUDIT', 'Laporan Keuangan Audited', 'Laporan keuangan yang diaudit.', 'kelengkapan-vendor', false),
        ('LAP_KEUANGAN_AUDIT', 'Laporan Keuangan Audited', 'Laporan keuangan yang diaudit.', 'persyaratan-tender', false),
        ('LAP_KEUANGAN_NONAUDIT', 'Laporan Keuangan Non-Audited', 'Laporan keuangan tanpa audit.', 'kelengkapan-vendor', false),
        ('REKENING_KORAN', 'Rekening Koran', 'Mutasi rekening penyedia.', 'kelengkapan-vendor', false),
        ('PENGALAMAN_KONTRAK', 'Kontrak Pengalaman', 'Kontrak pekerjaan sejenis.', 'kelengkapan-vendor', false),
        ('PENGALAMAN_KONTRAK', 'Kontrak Pengalaman', 'Kontrak pekerjaan sejenis.', 'persyaratan-tender', false),
        ('PENGALAMAN_BAST', 'BAST Pengalaman', 'Berita acara serah terima pekerjaan sejenis.', 'kelengkapan-vendor', false),
        ('PENGALAMAN_BAST', 'BAST Pengalaman', 'Berita acara serah terima pekerjaan sejenis.', 'persyaratan-tender', false),
        ('SURAT_DUKUNGAN', 'Surat Dukungan', 'Dukungan prinsipal atau pabrikan.', 'kelengkapan-vendor', false),
        ('SURAT_DUKUNGAN', 'Surat Dukungan', 'Dukungan prinsipal atau pabrikan.', 'persyaratan-tender', false),
        ('DOKUMEN_PENAWARAN', 'Dokumen Penawaran', 'Sampul berkas penawaran.', 'persyaratan-tender', true),
        ('SURAT_PENAWARAN', 'Surat Penawaran', 'Surat pengantar penawaran.', 'persyaratan-tender', true),
        ('PENAWARAN_TEKNIS', 'Penawaran Teknis', 'Proposal teknis penyedia.', 'persyaratan-tender', true),
        ('PENAWARAN_HARGA', 'Penawaran Harga', 'Penawaran harga penyedia.', 'persyaratan-tender', true),
        ('RINCIAN_HARGA', 'Rincian Harga', 'Daftar kuantitas dan harga penawaran.', 'persyaratan-tender', true),
        ('JAMINAN_PENAWARAN', 'Jaminan Penawaran', 'Jaminan atas penawaran harga.', 'persyaratan-tender', true),
        ('PAKTA_INTEGRITAS', 'Pakta Integritas', 'Pernyataan integritas peserta.', 'persyaratan-tender', true),
        ('SURAT_KUASA', 'Surat Kuasa', 'Kuasa penandatangan penawaran.', 'persyaratan-tender', false),
        ('TKDN', 'Sertifikat TKDN', 'Tingkat komponen dalam negeri.', 'persyaratan-tender', false),
        ('SURAT_DUKUNGAN_BANK', 'Surat Dukungan Bank', 'Dukungan pendanaan dari bank.', 'persyaratan-tender', false),
        ('BUKTI_UNDANGAN', 'Bukti Undangan', 'Konfirmasi keikutsertaan tender terbatas.', 'persyaratan-tender', false),
        ('SURAT_KESANGGUPAN', 'Surat Pernyataan Kesanggupan', 'Kesanggupan melaksanakan pekerjaan.', 'persyaratan-tender', false),
        ('DOKUMEN_KUALIFIKASI', 'Dokumen Kualifikasi', 'Isian kualifikasi yang diunggah di tender.', 'persyaratan-tender', false),
        ('KEBUTUHAN_UNIT', 'Dokumen Kebutuhan dari Unit', 'Kebutuhan yang diajukan unit pemohon.', 'dokumen-pengadaan', true),
        ('IZIN_PRINSIP', 'Izin Prinsip', 'Persetujuan prinsip sebelum pengadaan.', 'dokumen-pengadaan', false),
        ('PERSETUJUAN_ANGGARAN', 'Persetujuan Anggaran', 'Persetujuan anggaran paket.', 'dokumen-pengadaan', false),
        ('TOR_KAK', 'TOR/KAK', 'Kerangka acuan kerja.', 'dokumen-pengadaan', true),
        ('RKS_ADMINISTRASI', 'RKS Administrasi', 'Rencana kerja dan syarat administrasi.', 'dokumen-pengadaan', true),
        ('RKS_TEKNIS', 'RKS Teknis', 'Rencana kerja dan syarat teknis.', 'dokumen-pengadaan', true),
        ('DOKUMEN_TEKNIS_PENGADAAN', 'Dokumen Teknis Pengadaan', 'Spesifikasi yang disusun panitia, bukan penawaran vendor.', 'dokumen-pengadaan', true),
        ('BOQ', 'BoQ', 'Daftar kuantitas pemilik pekerjaan.', 'dokumen-pengadaan', true),
        ('HPS', 'HPS', 'Harga perkiraan sendiri. Tidak untuk vendor.', 'dokumen-pengadaan', true),
        ('UNDANGAN', 'Undangan', 'Undangan kepada penyedia.', 'dokumen-pengadaan', false),
        ('BA_AANWIJZING', 'Berita Acara Aanwijzing', 'Catatan aanwijzing.', 'dokumen-pengadaan', false),
        ('BA_PEMBUKAAN', 'Berita Acara Pembukaan', 'Catatan pembukaan penawaran.', 'dokumen-pengadaan', false),
        ('BA_EVALUASI', 'Berita Acara Evaluasi', 'Catatan evaluasi.', 'dokumen-pengadaan', false),
        ('BA_HASIL', 'Berita Acara Hasil', 'Catatan hasil pengadaan.', 'dokumen-pengadaan', false),
        ('DOKUMEN_PENETAPAN', 'Dokumen Penetapan', 'Penetapan pemenang.', 'dokumen-pengadaan', true),
        ('SURAT_PENUNJUKAN', 'Surat Penunjukan Penyedia', 'Penunjukan penyedia pelaksana.', 'dokumen-pengadaan', false);

    EXECUTE format($sql$
        INSERT INTO %1$I.md_jenis_dokumen (
            instansi_id, jenis_dokumen_kode, jenis_dokumen_nama, jenis_dokumen_keterangan
        )
        SELECT i.instansi_id, s.kode, s.nama, s.keterangan
          FROM %1$I.instansi i
          JOIN (
              SELECT DISTINCT ON (kode) kode, nama, keterangan
                FROM _jenis_seed
               ORDER BY kode
          ) s ON true
        ON CONFLICT (instansi_id, jenis_dokumen_kode) DO NOTHING
    $sql$, v_schema);

    EXECUTE format($sql$
        INSERT INTO %1$I.md_jenis_dokumen_flag (
            instansi_id, jenis_dokumen_id, jenis_dokumen_flag, jenis_dokumen_required
        )
        SELECT j.instansi_id, j.jenis_dokumen_id, s.flag, s.wajib
          FROM %1$I.md_jenis_dokumen j
          JOIN _jenis_seed s ON s.kode = j.jenis_dokumen_kode
        ON CONFLICT (jenis_dokumen_id, jenis_dokumen_flag) DO NOTHING
    $sql$, v_schema);

    IF to_regclass(format('%I.vendor_requirement_type', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            UPDATE %1$I.vendor_requirement_type vr
               SET jenis_dokumen_kode = m.jenis_kode,
                   updated_at = now()
              FROM (VALUES
                    ('NIB', 'NIB'),
                    ('AKTA_PENDIRIAN', 'AKTA_PENDIRIAN'),
                    ('AKTA_PERUBAHAN', 'AKTA_PERUBAHAN'),
                    ('AKTA_AHU', 'AKTA_AHU'),
                    ('IZIN', 'IZIN_USAHA'),
                    ('LAP_PAJAK', 'LAP_PAJAK'),
                    ('LAP_KEUANGAN', 'LAP_KEUANGAN'),
                    ('LAP_KEUANGAN_AUDIT', 'LAP_KEUANGAN_AUDIT'),
                    ('LAP_KEUANGAN_NONAUDIT', 'LAP_KEUANGAN_NONAUDIT')
              ) AS m(vendor_kode, jenis_kode)
             WHERE vr.kode = m.vendor_kode
               AND vr.input_type IN ('file', 'form_file')
               AND vr.jenis_dokumen_kode IS NULL
               AND EXISTS (
                    SELECT 1
                      FROM %1$I.md_jenis_dokumen j
                     WHERE j.instansi_id = vr.instansi_id
                       AND j.jenis_dokumen_kode = m.jenis_kode
               )
        $sql$, v_schema);
    END IF;

    IF to_regclass(format('%I.tender_requirement_type', v_schema)) IS NOT NULL THEN
        EXECUTE format($sql$
            UPDATE %1$I.tender_requirement_type tr
               SET jenis_dokumen_kode = m.jenis_kode,
                   updated_at = now()
              FROM (VALUES
                    ('REQ_NIB', 'NIB'),
                    ('REQ_AKTA', 'AKTA_PENDIRIAN'),
                    ('REQ_IZIN', 'IZIN_USAHA'),
                    ('REQ_PAJAK', 'LAP_PAJAK'),
                    ('REQ_LK', 'LAP_KEUANGAN'),
                    ('REQ_LK_AUDIT', 'LAP_KEUANGAN_AUDIT'),
                    ('REQ_TEKNIS', 'PENAWARAN_TEKNIS'),
                    ('REQ_HARGA', 'PENAWARAN_HARGA')
              ) AS m(req_kode, jenis_kode)
             WHERE tr.kode = m.req_kode
               AND tr.source_mode IN ('profile_or_upload', 'tender_upload')
               AND tr.jenis_dokumen_kode IS NULL
               AND EXISTS (
                    SELECT 1
                      FROM %1$I.md_jenis_dokumen j
                     WHERE j.instansi_id = tr.instansi_id
                       AND j.jenis_dokumen_kode = m.jenis_kode
               )
        $sql$, v_schema);
    END IF;

    FOREACH v_mid IN ARRAY ARRAY['master-kelengkapan', 'master-persyaratan'] LOOP
        EXECUTE format($sql$
            INSERT INTO %1$I.fw_actions (module_id, action_id, "option", action, description, log, created_at, updated_at)
            VALUES (%2$L, 'jenis_dokumen_list', 'jenis_dokumen', 'list', 'Daftar jenis dokumen untuk tautan berkas', 0, NOW(), NOW())
            ON CONFLICT (module_id, action_id) DO NOTHING
        $sql$, v_schema, v_mid);
        FOREACH v_gid IN ARRAY ARRAY['developer', 'admin-master-data', 'admin-sistem'] LOOP
            EXECUTE format($sql$
                INSERT INTO %1$I.fw_group_has_actions (group_id, module_id, action_id, created_at, updated_at)
                SELECT %2$L, %3$L, 'jenis_dokumen_list', NOW(), NOW()
                 WHERE EXISTS (SELECT 1 FROM %1$I.fw_groups WHERE group_id = %2$L)
                ON CONFLICT (group_id, module_id, action_id) DO NOTHING
            $sql$, v_schema, v_gid, v_mid);
        END LOOP;
    END LOOP;

    RAISE NOTICE '471: kode jenis dokumen, seed katalog, dan tautan kelengkapan/persyaratan siap di schema %.', v_schema;
END $$;
