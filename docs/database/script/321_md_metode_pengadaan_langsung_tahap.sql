-- =============================================================================
-- 321 — Metode Pengadaan Langsung + pemetaan tahap + persyaratan dokumen
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
--
-- Latar: skrip 199 menghapus `pengadaan-langsung` dari md_metode (diremap ke
-- penunjukan-langsung). Modul daftar `paket-pengadaan-langsung` membutuhkan
-- metode master kembali, beserta template tahap (selaras skrip 145):
--   1 penawaran_harga → 2 klarifikasi_negosiasi → 3 po_spk → 4 kontrak
--
-- Juga seed contoh md_dokumen_metode (persyaratan) untuk metode ini.
-- Idempoten: ON CONFLICT / WHERE NOT EXISTS.
--
-- Eksekusi setelah konfirmasi (rule 23):
--   ./script/run-pg-sql.sh docs/database/script/321_md_metode_pengadaan_langsung_tahap.sql
-- =============================================================================

DO $$
DECLARE
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'
    );
    v_actor text;
    v_instansi uuid;
    v_metode uuid;
    n_metode int := 0;
    n_tahap int := 0;
    n_dok int := 0;
    n_batch int := 0;
    r record;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    PERFORM set_config('search_path', v_schema, true);

    IF to_regclass(format('%I.md_metode', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_metode tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.md_tahap', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_tahap tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.md_metode_tahap', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_metode_tahap tidak ditemukan.', v_schema;
    END IF;

    SELECT user_id INTO v_actor
      FROM fw_users
     ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id
     LIMIT 1;
    v_actor := COALESCE(v_actor, 'seed-321');

    -- Pastikan tahap yang dipakai mapping ada (idempoten).
    INSERT INTO md_tahap (tahap_kode, tahap_nama, tahap_kategori, default_day)
    VALUES
        ('penawaran_harga', 'Pemasukan Surat Penawaran Harga (SPH)', 'Konfigurabel', 5),
        ('klarifikasi_negosiasi', 'Klarifikasi & Negosiasi', 'Konfigurabel', 5),
        ('po_spk', 'PO / SPK', 'Konfigurabel', 5),
        ('kontrak', 'Kontrak', 'Konfigurabel', 5)
    ON CONFLICT (tahap_kode) DO NOTHING;

    -- Tenant yang sudah punya metode lain, atau fallback demo.
    FOR r IN
        SELECT DISTINCT instansi_id FROM md_metode
         WHERE tenant_id IS NOT NULL
        UNION
        SELECT DISTINCT instansi_id FROM instansi WHERE instansi_id IS NOT NULL
         WHERE tenant_id IS NOT NULL
        UNION
        SELECT 'a19e0300-0000-4000-8000-000000000001'::uuid
    LOOP
        v_instansi := r.tenant_id;

        INSERT INTO md_metode (
            instansi_id, metode_kode, metode_nama, metode_deskripsi,
            metode_urutan, created_by, updated_by, created_at, updated_at
        ) VALUES (
            v_instansi,
            'pengadaan-langsung',
            'Pengadaan Langsung',
            'Pengadaan dengan mengundang beberapa penyedia secara langsung (tanpa tender terbuka).',
            40,
            v_actor, v_actor, NOW(), NOW()
        )
        ON CONFLICT (instansi_id, metode_kode) DO UPDATE SET
            metode_nama = EXCLUDED.metode_nama,
            metode_deskripsi = EXCLUDED.metode_deskripsi,
            metode_urutan = EXCLUDED.metode_urutan,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW();

        SELECT metode_id INTO v_metode
          FROM md_metode
         WHERE instansi_id = v_instansi AND metode_kode = 'pengadaan-langsung'
         LIMIT 1;

        IF v_metode IS NULL THEN
            CONTINUE;
        END IF;
        n_metode := n_metode + 1;

        -- Pemetaan tahap (urutan + wajib + tampil vendor) — selaras 145.
        WITH peta(tahap_kode, urutan, wajib, vendor) AS (VALUES
            ('penawaran_harga', 1, false, true),
            ('klarifikasi_negosiasi', 2, false, true),
            ('po_spk', 3, false, true),
            ('kontrak', 4, false, true)
        )
        INSERT INTO md_metode_tahap (instansi_id, metode_id, tahap_id,
            metode_tahap_urutan, metode_tahap_wajib, metode_tahap_tampil_vendor,
            metode_tahap_default, created_by, updated_by, created_at, updated_at
        )
        SELECT
            v_instansi, v_metode, t.tahap_id,
            p.urutan, p.wajib, p.vendor,
            true, v_actor, v_actor, NOW(), NOW()
          FROM peta p
          JOIN md_tahap t ON t.tahap_kode = p.tahap_kode
         WHERE NOT EXISTS (
               SELECT 1 FROM md_metode_tahap x
                WHERE x.metode_id = v_metode AND x.tahap_id = t.tahap_id
           );

        GET DIAGNOSTICS n_batch = ROW_COUNT;
        n_tahap := n_tahap + n_batch;

        -- Persyaratan dokumen contoh.
        IF to_regclass(format('%I.md_dokumen_metode', v_schema)) IS NOT NULL THEN
            INSERT INTO md_dokumen_metode (dokumen_metode_id, instansi_id, metode_id,
                dokumen_metode_nama, dokumen_metode_wajib,
                created_by, updated_by, created_at, updated_at
            )
            SELECT gen_random_uuid(), v_instansi, v_metode, s.nama, s.wajib,
                   v_actor, v_actor, NOW(), NOW()
              FROM (VALUES
                ('NIB (Nomor Induk Berusaha)', true),
                ('NPWP', true),
                ('Surat Penawaran', true),
                ('Dokumen Teknis / Spesifikasi', true),
                ('Pakta Integritas', true),
                ('Surat Pernyataan Kesanggupan', true),
                ('Bukti Undangan / Konfirmasi Keikutsertaan', false)
              ) AS s(nama, wajib)
            ON CONFLICT (metode_id, dokumen_metode_nama) DO NOTHING;

            GET DIAGNOSTICS n_batch = ROW_COUNT;
            n_dok := n_dok + n_batch;
        END IF;
    END LOOP;

    -- Rapikan urutan empat metode inti (tenant mana pun).
    UPDATE md_metode SET metode_urutan = 10, updated_at = NOW() WHERE metode_kode = 'tender';
    UPDATE md_metode SET metode_urutan = 20, updated_at = NOW() WHERE metode_kode = 'tender-terbatas';
    UPDATE md_metode SET metode_urutan = 30, updated_at = NOW() WHERE metode_kode = 'penunjukan-langsung';
    UPDATE md_metode SET metode_urutan = 40, updated_at = NOW() WHERE metode_kode = 'pengadaan-langsung';

    RAISE NOTICE
        '321: pengadaan-langsung siap (tenant-metode≈%, tahap insert batch, dokumen batch; schema %).',
        n_metode, v_schema;
END $$;
