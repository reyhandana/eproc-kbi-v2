-- =============================================================================
-- 375 — Seed pengumuman terbit untuk tampil di portal publik (/front → Pengadaan)
--
-- Target PostgreSQL:
--   host/database/schema : DB_* / DB_PG_SCHEMA di apps/api/.env
--
-- Prasyarat:
--   - 164 (paket_pengumuman)
--   - Paket contoh PKT-2026-S226-01 … 05 + paket_tahap kode pengumuman
--
-- Efek:
--   Sisip/perbarui 5 baris paket_pengumuman status diterbitkan (belum ditarik)
--   agar listPengadaan portal-publik menampilkan:
--     - Dibuka       : S226-01, S226-02, S226-04
--     - Ditutup      : S226-03
--     - Akan Datang  : S226-05
--
-- Idempoten: nomor PENG-PORTAL-S226-0{1..5} per tenant.
-- JANGAN dijalankan agent tanpa konfirmasi eksplisit.
--   ./script/run-pg-sql.sh docs/database/script/375_seed_portal_pengumuman_paket.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_actor text;
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan. Sesuaikan DB_PG_SCHEMA.', v_schema;
    END IF;

    IF to_regclass(format('%I.paket_pengumuman', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.paket_pengumuman belum ada. Jalankan 164 dulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;
    v_actor := COALESCE(v_actor, 'system');

    EXECUTE format($sql$
        WITH sumber AS (
            SELECT *
            FROM (VALUES
                (
                    'PKT-2026-S226-01',
                    'PENG-PORTAL-S226-01',
                    'Pengumuman Pengadaan Server dan Storage Data Center',
                    'Panitia mengundang penyedia yang memenuhi syarat untuk mengikuti pengadaan server dan storage data center. Penawaran disampaikan melalui portal sesuai jadwal tahapan.',
                    now() - interval '7 days',
                    now() + interval '14 days',
                    'dibuka'
                ),
                (
                    'PKT-2026-S226-02',
                    'PENG-PORTAL-S226-02',
                    'Pengumuman Pengadaan Proyektor dan Layar Ruang Kuliah',
                    'Pengadaan proyektor dan layar untuk ruang kuliah. Calon penyedia dapat mengunduh dokumen publik dan mendaftar melalui portal.',
                    now() - interval '3 days',
                    now() + interval '10 days',
                    'dibuka'
                ),
                (
                    'PKT-2026-S226-03',
                    'PENG-PORTAL-S226-03',
                    'Pengumuman Pengadaan Switch Jaringan Access 48 Port',
                    'Periode pengumuman untuk pengadaan switch jaringan access 48 port telah berakhir. Arsip ditampilkan untuk transparansi.',
                    now() - interval '30 days',
                    now() - interval '5 days',
                    'ditutup'
                ),
                (
                    'PKT-2026-S226-04',
                    'PENG-PORTAL-S226-04',
                    'Pengumuman Jasa Pemeliharaan AC Gedung Kantor Pusat',
                    'Pengadaan jasa pemeliharaan AC gedung kantor pusat. Penyedia yang memenuhi kualifikasi dapat mengikuti proses sesuai metode tender terbatas.',
                    now() - interval '2 days',
                    now() + interval '21 days',
                    'dibuka'
                ),
                (
                    'PKT-2026-S226-05',
                    'PENG-PORTAL-S226-05',
                    'Pengumuman Jasa Konsultan Audit Keamanan Informasi',
                    'Pengumuman akan dibuka dalam beberapa hari. Siapkan dokumen kualifikasi jasa konsultan audit keamanan informasi.',
                    now() + interval '3 days',
                    now() + interval '20 days',
                    'akan_datang'
                )
            ) AS v(paket_kode, nomor, judul, uraian, mulai, batas, skenario)
        ),
        target AS (
            SELECT
                p.tenant_id,
                p.paket_id,
                pt.paket_tahap_id,
                s.nomor,
                s.judul,
                s.uraian,
                s.mulai,
                s.batas,
                s.skenario
            FROM sumber s
            JOIN %1$I.paket p
              ON p.paket_kode = s.paket_kode
            JOIN %1$I.paket_tahap pt
              ON pt.paket_id = p.paket_id
             AND pt.tenant_id = p.tenant_id
            JOIN %1$I.md_tahap t
              ON t.tahap_id = pt.tahap_id
             AND t.tahap_kode = 'pengumuman'
        ),
        upserted AS (
            INSERT INTO %1$I.paket_pengumuman (
                paket_pengumuman_id,
                tenant_id,
                paket_id,
                paket_tahap_id,
                pengumuman_nomor,
                pengumuman_judul,
                pengumuman_uraian,
                pengumuman_mulai,
                pengumuman_batas_akhir,
                pengumuman_kontak_nama,
                pengumuman_kontak_email,
                pengumuman_kontak_telp,
                pengumuman_status,
                pengumuman_revisi,
                pengumuman_diterbitkan_pada,
                pengumuman_diterbitkan_oleh,
                pengumuman_ditarik_pada,
                pengumuman_ditarik_alasan,
                created_by,
                updated_by,
                created_at,
                updated_at
            )
            SELECT
                gen_random_uuid(),
                t.tenant_id,
                t.paket_id,
                t.paket_tahap_id,
                t.nomor,
                t.judul,
                t.uraian,
                t.mulai,
                t.batas,
                'Panitia Pengadaan',
                'pengadaan@contoh.test',
                '021-555-0100',
                'diterbitkan',
                0,
                LEAST(t.mulai, now()),
                %2$L,
                NULL,
                NULL,
                %2$L,
                %2$L,
                now(),
                now()
            FROM target t
            ON CONFLICT (paket_tahap_id) DO UPDATE
            SET
                pengumuman_nomor = EXCLUDED.pengumuman_nomor,
                pengumuman_judul = EXCLUDED.pengumuman_judul,
                pengumuman_uraian = EXCLUDED.pengumuman_uraian,
                pengumuman_mulai = EXCLUDED.pengumuman_mulai,
                pengumuman_batas_akhir = EXCLUDED.pengumuman_batas_akhir,
                pengumuman_kontak_nama = EXCLUDED.pengumuman_kontak_nama,
                pengumuman_kontak_email = EXCLUDED.pengumuman_kontak_email,
                pengumuman_kontak_telp = EXCLUDED.pengumuman_kontak_telp,
                pengumuman_status = 'diterbitkan',
                pengumuman_diterbitkan_pada = COALESCE(paket_pengumuman.pengumuman_diterbitkan_pada, EXCLUDED.pengumuman_diterbitkan_pada),
                pengumuman_diterbitkan_oleh = COALESCE(paket_pengumuman.pengumuman_diterbitkan_oleh, EXCLUDED.pengumuman_diterbitkan_oleh),
                pengumuman_ditarik_pada = NULL,
                pengumuman_ditarik_alasan = NULL,
                updated_by = EXCLUDED.updated_by,
                updated_at = now()
            RETURNING 1
        )
        SELECT COUNT(*) FROM upserted
    $sql$, v_schema, v_actor) INTO v_n;

    -- Buka tahap pengumuman untuk skenario yang masih/akan dibuka (opsional, tampilan proses).
    EXECUTE format($sql$
        UPDATE %1$I.paket_tahap pt
        SET
            paket_tahap_status = CASE
                WHEN pg.pengumuman_batas_akhir < now() THEN 'closed'
                WHEN pg.pengumuman_mulai > now() THEN 'pending'
                ELSE 'ongoing'
            END,
            updated_by = %2$L,
            updated_at = now()
        FROM %1$I.paket_pengumuman pg
        WHERE pt.paket_tahap_id = pg.paket_tahap_id
          AND pg.pengumuman_nomor LIKE 'PENG-PORTAL-S226-%%'
    $sql$, v_schema, v_actor);

    IF v_n = 0 THEN
        RAISE EXCEPTION 'Tidak ada paket PKT-2026-S226-01…05 + tahap pengumuman. Seed paket contoh dulu.';
    END IF;

    RAISE NOTICE '375: % pengumuman portal (PENG-PORTAL-S226-*) diterbitkan di schema %.', v_n, v_schema;
END $$;
