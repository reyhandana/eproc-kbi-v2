-- =============================================================================
-- 428 — Terbitkan pengumuman portal untuk 10 paket seed 427 (PRQ-2026-0421..0430)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Halaman publik /front membaca paket_pengumuman status diterbitkan, bukan
-- hanya paket_status=published. Skrip ini:
--   • memastikan tahap kode pengumuman ada (pengadaan-langsung tidak punya default)
--   • upsert pengumuman resmi nomor PENG-2026-0421..0430, status diterbitkan,
--     jendela tayang sekarang − 3 hari s.d. + 21 hari (tampil sebagai Dibuka)
--
-- Idempoten. Prasyarat: 164 (paket_pengumuman), seed 427.
--   ./script/run-pg-sql.sh docs/database/script/428_seed_pengumuman_portal_prq_0421.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_instansi uuid;
    v_hari text;
    v_ani text;
    v_tahap uuid;
    v_n int := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema || ',public', true);

    IF to_regclass(format('%I.paket_pengumuman', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel paket_pengumuman belum ada. Jalankan 164 dulu.';
    END IF;

    SELECT tenant_id INTO v_instansi FROM instansi WHERE instansi_kode = '1' LIMIT 1;
    IF v_instansi IS NULL THEN
        SELECT tenant_id INTO v_instansi FROM organisasi LIMIT 1;
    END IF;

    SELECT tahap_id INTO v_tahap FROM md_tahap WHERE tahap_kode = 'pengumuman' LIMIT 1;
    IF v_tahap IS NULL THEN
        RAISE EXCEPTION 'Master tahap pengumuman tidak ditemukan.';
    END IF;

    SELECT user_id INTO v_hari FROM fw_users WHERE lower(username) = 'hari' LIMIT 1;
    SELECT user_id INTO v_ani FROM fw_users WHERE lower(username) = 'ani' LIMIT 1;
    v_hari := COALESCE(v_hari, v_ani, 'seed-428');
    v_ani := COALESCE(v_ani, v_hari);

    CREATE TEMP TABLE _pkt ON COMMIT DROP AS
    SELECT p.paket_id, p.paket_kode, p.paket_judul, p.paket_deskripsi,
           substring(p.paket_kode FROM '[0-9]+$') AS urut
      FROM paket p
     WHERE p.tenant_id = v_instansi
       AND p.paket_kode BETWEEN 'PRQ-2026-0421' AND 'PRQ-2026-0430';

    IF NOT EXISTS (SELECT 1 FROM _pkt) THEN
        RAISE EXCEPTION 'Paket PRQ-2026-0421..0430 tidak ada. Jalankan 427 dulu.';
    END IF;

    INSERT INTO paket_tahap (
        paket_tahap_id, tenant_id, paket_id, tahap_id, paket_tahap_urutan,
        paket_tahap_status, paket_tahap_mulai, paket_tahap_selesai,
        paket_tahap_wajib, created_by, updated_by
    )
    SELECT gen_random_uuid(), v_instansi, k.paket_id, v_tahap,
           COALESCE((SELECT max(pt.paket_tahap_urutan) FROM paket_tahap pt WHERE pt.paket_id = k.paket_id), 0) + 1,
           'ongoing', now() - interval '3 days', now() + interval '21 days',
           true, v_ani, v_ani
      FROM _pkt k
     WHERE NOT EXISTS (
        SELECT 1 FROM paket_tahap pt
        JOIN md_tahap t ON t.tahap_id = pt.tahap_id
         WHERE pt.paket_id = k.paket_id AND t.tahap_kode = 'pengumuman'
     );

    INSERT INTO paket_pengumuman (
        paket_pengumuman_id, tenant_id, paket_id, paket_tahap_id,
        pengumuman_nomor, pengumuman_judul, pengumuman_uraian,
        pengumuman_mulai, pengumuman_batas_akhir,
        pengumuman_kontak_nama, pengumuman_kontak_email, pengumuman_kontak_telp,
        pengumuman_status, pengumuman_revisi,
        pengumuman_diterbitkan_pada, pengumuman_diterbitkan_oleh,
        pengumuman_ditarik_pada, pengumuman_ditarik_alasan,
        created_by, updated_by, created_at, updated_at
    )
    SELECT gen_random_uuid(), v_instansi, k.paket_id, pt.paket_tahap_id,
           'PENG-2026-' || lpad(k.urut, 4, '0'),
           'Pengumuman ' || k.paket_judul,
           COALESCE(NULLIF(trim(k.paket_deskripsi), ''),
                    'Panitia mengundang penyedia yang memenuhi syarat. Penawaran disampaikan melalui portal sesuai jadwal tahapan.'),
           now() - interval '3 days', now() + interval '21 days',
           'Panitia Pengadaan', 'pengadaan@grahatama.test', '021-555-0100',
           'diterbitkan', 0, now(), v_hari, NULL, NULL,
           v_ani, v_hari, now(), now()
      FROM _pkt k
      JOIN paket_tahap pt ON pt.paket_id = k.paket_id
      JOIN md_tahap t ON t.tahap_id = pt.tahap_id AND t.tahap_kode = 'pengumuman'
    ON CONFLICT (paket_tahap_id) DO UPDATE
    SET pengumuman_nomor = EXCLUDED.pengumuman_nomor,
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
        updated_at = now();
    GET DIAGNOSTICS v_n = ROW_COUNT;

    UPDATE paket_tahap pt
       SET paket_tahap_status = 'ongoing',
           updated_by = v_hari,
           updated_at = now()
      FROM _pkt k
     WHERE pt.paket_id = k.paket_id
       AND pt.tahap_id = v_tahap;

    RAISE NOTICE '428: % pengumuman portal diterbitkan untuk PRQ-2026-0421..0430 (schema %).', v_n, v_schema;
END $$;
