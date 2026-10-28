-- =============================================================================
-- 333 — Contoh 10 berita / pengumuman
--
-- Target PostgreSQL:
--   host     : DB_HOST di apps/api/.env
--   database : DB_DATABASE di apps/api/.env
--   schema   : DB_PG_SCHEMA (proyek ini: eproc)
--
-- Prasyarat: 331 (tabel + kategori 01, 01.01, 02, 02.01)
-- Idempoten: nomor BRT-2026-0001 s.d. 0010 tidak diduplikasi.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/333_seed_berita_contoh.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_instansi uuid;
    v_actor text;
    v_missing int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    EXECUTE format(
        'SELECT tenant_id FROM %I.berita_kategori WHERE berita_kategori_kode = %L ORDER BY tenant_id LIMIT 1',
        v_schema, '01'
    ) INTO v_instansi;
    IF v_instansi IS NULL THEN
        RAISE EXCEPTION 'Kategori berita 01 belum ada. Jalankan 331 terlebih dahulu.';
    END IF;

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;
    v_actor := COALESCE(v_actor, 'system');

    EXECUTE format($sql$
        INSERT INTO %1$I.berita (
            tenant_id, berita_kategori_id, berita_nomor, berita_jenis, berita_judul, berita_slug,
            berita_ringkasan, berita_isi, berita_status, berita_sematkan,
            berita_terbit_pada, berita_tayang_mulai, berita_tayang_selesai,
            created_by, updated_by, created_at, updated_at
        )
        SELECT
            %2$L::uuid,
            k.berita_kategori_id,
            s.nomor,
            s.jenis,
            s.judul,
            s.slug,
            s.ringkasan,
            s.isi,
            s.status,
            s.sematkan,
            CASE WHEN s.terbit_hari IS NULL THEN NULL ELSE now() + make_interval(days => s.terbit_hari) END,
            CASE WHEN s.mulai_hari IS NULL THEN NULL ELSE now() + make_interval(days => s.mulai_hari) END,
            CASE WHEN s.selesai_hari IS NULL THEN NULL ELSE now() + make_interval(days => s.selesai_hari) END,
            %3$L,
            %3$L,
            now() + make_interval(days => COALESCE(s.terbit_hari, -1)),
            now()
        FROM (VALUES
            (
                'BRT-2026-0001', 'pengumuman', 'Jadwal pendaftaran pengadaan semester ini',
                'jadwal-pendaftaran-pengadaan-semester-ini',
                'Pendaftaran penyedia untuk paket semester ini dibuka hingga akhir bulan.',
                '<p>Pendaftaran penyedia untuk paket semester ini sudah dibuka. Dokumen dapat diunggah melalui portal sampai batas waktu yang tercantum pada masing-masing pengadaan.</p><ul><li>Siapkan izin usaha dan dokumen kualifikasi yang masih berlaku.</li><li>Periksa jadwal aanwijzing sebelum mengirim penawaran.</li></ul>',
                'terbit', 1, '02.01', -2, -2, NULL
            ),
            (
                'BRT-2026-0002', 'berita', 'Portal pengadaan resmi dapat diakses publik',
                'portal-pengadaan-resmi-dapat-diakses-publik',
                'Halaman depan menampilkan pengadaan dan pengumuman yang sudah diterbitkan.',
                '<p>Halaman publik kini menampilkan pengadaan yang sudah diumumkan serta berita yang sasarannya halaman publik dan statusnya terbit.</p><p>Draf dan arsip tidak ikut ditampilkan.</p>',
                'terbit', 0, '01.01', -5, -5, NULL
            ),
            (
                'BRT-2026-0003', 'pengumuman', 'Penyesuaian layanan helpdesk pengadaan',
                'penyesuaian-layanan-helpdesk-pengadaan',
                'Layanan bantuan pengadaan beroperasi pada hari kerja pukul 08.00–16.00.',
                '<p>Mulai pekan ini layanan bantuan pengadaan melayani pertanyaan unit dan penyedia pada hari kerja, pukul 08.00 sampai 16.00.</p><p>Pertanyaan di luar jam tersebut dibalas pada hari kerja berikutnya.</p>',
                'terbit', 0, '02', -1, -1, 30
            ),
            (
                'BRT-2026-0004', 'berita', 'Arah kebijakan pengadaan Direktorat Pengadaan',
                'arah-kebijakan-pengadaan-direktorat-pengadaan',
                'Unit di bawah Direktorat Pengadaan memakai pedoman perencanaan paket yang baru.',
                '<p>Direktorat Pengadaan menetapkan pedoman perencanaan paket untuk unit di bawahnya. Pedoman ini berlaku bagi unit yang dipilih maupun unit turunannya.</p><ul><li>Rencana paket disusun sebelum permintaan diajukan.</li><li>Perubahan jadwal dicatat pada paket terkait.</li></ul>',
                'terbit', 0, '01', -3, -3, NULL
            ),
            (
                'BRT-2026-0005', 'pengumuman', 'Batas waktu pengajuan kebutuhan anggaran',
                'batas-waktu-pengajuan-kebutuhan-anggaran',
                'Direktorat Keuangan menutup pengajuan kebutuhan anggaran pada akhir pekan depan.',
                '<p>Direktorat Keuangan mengingatkan unit terkait agar kebutuhan anggaran yang belum masuk segera diajukan sebelum akhir pekan depan.</p>',
                'terbit', 0, '02', -1, -1, 10
            ),
            (
                'BRT-2026-0006', 'pengumuman', 'Pembaruan dokumen kualifikasi penyedia',
                'pembaruan-dokumen-kualifikasi-penyedia',
                'Seluruh penyedia diminta memastikan dokumen kualifikasi masih berlaku.',
                '<p>Seluruh penyedia yang terdaftar diminta memeriksa masa berlaku izin, akta, dan dokumen kualifikasi. Dokumen yang sudah kedaluwarsa tidak dapat dipakai pada pengadaan berikutnya.</p>',
                'terbit', 0, '02.01', -4, -4, NULL
            ),
            (
                'BRT-2026-0007', 'pengumuman', 'Kesempatan pengadaan untuk penyedia barang',
                'kesempatan-pengadaan-untuk-penyedia-barang',
                'Pengumuman ini ditujukan kepada penyedia dengan kategori Barang.',
                '<p>Beberapa paket barang akan dibuka dalam waktu dekat. Penyedia dengan kategori Barang dapat memantau daftar pengadaan dan menyiapkan penawaran.</p>',
                'terbit', 0, '02.01', -2, -2, NULL
            ),
            (
                'BRT-2026-0008', 'pengumuman', 'Klarifikasi untuk peserta pengadaan yang sedang berjalan',
                'klarifikasi-untuk-peserta-pengadaan-yang-sedang-berjalan',
                'Peserta pengadaan aktif, termasuk paket server dan switch, diharapkan membaca catatan klarifikasi.',
                '<p>Peserta pada pengadaan yang sedang berjalan diminta membaca catatan klarifikasi. Pengumuman ini juga menyasar peserta paket server dan storage serta paket switch jaringan.</p><ul><li>Pengadaan Server dan Storage Data Center</li><li>Pengadaan Switch Jaringan Access 48 Port</li></ul>',
                'terbit', 0, '02.01', -1, -1, 14
            ),
            (
                'BRT-2026-0009', 'berita', 'Catatan rapat koordinasi pengadaan',
                'catatan-rapat-koordinasi-pengadaan',
                'Draf catatan rapat. Belum diterbitkan.',
                '<p>Rapat koordinasi membahas jadwal paket semester ini. Catatan ini masih draf dan belum dibagikan.</p>',
                'draf', 0, '01.01', NULL, NULL, NULL
            ),
            (
                'BRT-2026-0010', 'pengumuman', 'Pengumuman pengadaan periode yang sudah ditutup',
                'pengumuman-pengadaan-periode-yang-sudah-ditutup',
                'Arsip pengumuman periode lalu. Tidak lagi tayang.',
                '<p>Pengumuman periode lalu telah ditutup dan dipindahkan ke arsip. Isi ini disimpan sebagai riwayat.</p>',
                'arsip', 0, '02', -40, -40, -10
            )
        ) AS s(
            nomor, jenis, judul, slug, ringkasan, isi, status, sematkan, kat_kode,
            terbit_hari, mulai_hari, selesai_hari
        )
        JOIN %1$I.berita_kategori k
          ON k.tenant_id = %2$L::uuid
         AND k.berita_kategori_kode = s.kat_kode
        ON CONFLICT (tenant_id, berita_nomor) DO NOTHING
    $sql$, v_schema, v_instansi, v_actor);

    EXECUTE format(
        'SELECT count(*) FROM (VALUES (%L),(%L),(%L),(%L),(%L),(%L),(%L),(%L),(%L),(%L)) AS s(nomor) LEFT JOIN %I.berita b ON b.tenant_id = %L::uuid AND b.berita_nomor = s.nomor WHERE b.berita_id IS NULL',
        'BRT-2026-0001', 'BRT-2026-0002', 'BRT-2026-0003', 'BRT-2026-0004', 'BRT-2026-0005',
        'BRT-2026-0006', 'BRT-2026-0007', 'BRT-2026-0008', 'BRT-2026-0009', 'BRT-2026-0010',
        v_schema, v_instansi
    ) INTO v_missing;
    IF v_missing <> 0 THEN
        RAISE EXCEPTION 'Sebagian berita contoh gagal disimpan. Periksa kategori 01, 01.01, 02, dan 02.01.';
    END IF;

    CREATE TEMP TABLE tmp_berita_audiens (
        nomor text,
        jenis text,
        ref_kode text,
        teks text,
        ref_id uuid
    ) ON COMMIT DROP;

    INSERT INTO tmp_berita_audiens (nomor, jenis, ref_kode, teks) VALUES
        ('BRT-2026-0001', 'publik', NULL, NULL),
        ('BRT-2026-0002', 'publik', NULL, NULL),
        ('BRT-2026-0003', 'publik', NULL, NULL),
        ('BRT-2026-0003', 'unit_semua', NULL, NULL),
        ('BRT-2026-0004', 'unit', 'DIR-PENG', NULL),
        ('BRT-2026-0005', 'unit', 'DIR-KEU', NULL),
        ('BRT-2026-0006', 'vendor_semua', NULL, NULL),
        ('BRT-2026-0007', 'vendor_kategori', NULL, 'Barang'),
        ('BRT-2026-0008', 'vendor_pengadaan_aktif', NULL, NULL),
        ('BRT-2026-0008', 'vendor_pengadaan', 'PKT-2026-S226-01', NULL),
        ('BRT-2026-0008', 'vendor_pengadaan', 'PKT-2026-S226-03', NULL),
        ('BRT-2026-0009', 'unit_semua', NULL, NULL),
        ('BRT-2026-0010', 'publik', NULL, NULL);

    EXECUTE format($sql$
        UPDATE tmp_berita_audiens t
        SET ref_id = o.organisasi_id
        FROM %1$I.organisasi o
        WHERE t.jenis = 'unit'
          AND o.tenant_id = %2$L::uuid
          AND o.organisasi_kode = t.ref_kode
    $sql$, v_schema, v_instansi);

    EXECUTE format($sql$
        UPDATE tmp_berita_audiens t
        SET ref_id = p.paket_id
        FROM %1$I.paket p
        WHERE t.jenis = 'vendor_pengadaan'
          AND p.tenant_id = %2$L::uuid
          AND p.paket_kode = t.ref_kode
    $sql$, v_schema, v_instansi);

    IF EXISTS (
        SELECT 1 FROM tmp_berita_audiens
        WHERE jenis IN ('unit', 'vendor_pengadaan') AND ref_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Unit DIR-PENG / DIR-KEU atau paket PKT-2026-S226-01 / PKT-2026-S226-03 tidak ditemukan pada tenant contoh.';
    END IF;

    EXECUTE format($sql$
        INSERT INTO %1$I.berita_audiens (
            tenant_id, berita_id, berita_audiens_jenis, berita_audiens_ref, berita_audiens_teks, created_at
        )
        SELECT b.tenant_id, b.berita_id, t.jenis, t.ref_id, t.teks, now()
        FROM tmp_berita_audiens t
        JOIN %1$I.berita b
          ON b.tenant_id = %2$L::uuid
         AND b.berita_nomor = t.nomor
        WHERE NOT EXISTS (
            SELECT 1
            FROM %1$I.berita_audiens a
            WHERE a.berita_id = b.berita_id
              AND a.berita_audiens_jenis = t.jenis
              AND a.berita_audiens_ref IS NOT DISTINCT FROM t.ref_id
              AND a.berita_audiens_teks IS NOT DISTINCT FROM t.teks
        )
    $sql$, v_schema, v_instansi);
END $$;
