-- =============================================================================
-- 145 — Seed master Tahap + Metode + Pemetaan Metode-Tahap (bersumber ref_tahap / ref_tahap_metode eproc-pid)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env (v_schema_default: eproc)
-- Prasyarat: tabel md_tahap, md_metode, md_metode_tahap (skrip master data), tenant demo a19e0000-...-0001
--
-- Pemetaan kode eproc-pid → md_tahap (kode sudah ada dipakai ulang, agar stage engine paket tetap cocok):
--   announcement → pengumuman (baru)        propose → penawaran_harga (baru)
--   invitation   → undangan (baru)          aanwijzing → aanwijzing
--   evaluation   → evaluasi          negotiation → klarifikasi_negosiasi
--   final-evaluation → penetapan_pemenang   sanggah → masa_sanggah
--   beauty-contest → beauty_contest         contract (SPK) → po_spk
--   contract-2 (Kontrak) → kontrak (baru)
-- Tahap baru memakai kategori Konfigurabel dan belum punya modul stage (tampil sebagai stub di ruang kerja paket).
-- Metode eproc-pid: Tender Terbatas, Penunjukan Langsung (sudah ada) + Pengadaan Langsung, Penunjukan Langsung
-- Mitra Bisnis, Kerjasama Langsung (baru). Urutan, wajib (required), dan tampil vendor (onvendor) dari eproc-pid;
-- hari kerja default 5 (hari_kerja) diisi ke md_tahap.default_day bila masih kosong.
--
-- Idempoten: ON CONFLICT DO NOTHING / WHERE NOT EXISTS; data yang sudah ada tidak diubah (kecuali default_day kosong).
-- Eksekusi (setelah konfirmasi, rule 23):
--   ./script/run-pg-sql.sh docs/database/script/145_seed_tahap_metode_dari_eproc_pid.sql
-- =============================================================================

DO $$
DECLARE
    v_schema text := COALESCE(
        NULLIF(trim(current_setting('app.schema', true)), ''),
        'eproc'  -- v_schema_default — samakan dengan DB_PG_SCHEMA di apps/api/.env
    );
    v_instansi uuid := 'a19e0300-0000-4000-8000-000000000001';
    v_config_tenant uuid := 'a19e0000-0000-4000-8000-000000000001';
BEGIN
    -- 1) Tahap baru (kode unik global).
    EXECUTE format($q$
        INSERT INTO %1$I.md_tahap (tahap_kode, tahap_nama, tahap_kategori, default_day)
        VALUES
            ('pengumuman',      'Pengumuman',                            'Konfigurabel', 5),
            ('penawaran_harga', 'Pemasukan Surat Penawaran Harga (SPH)', 'Konfigurabel', 5),
            ('undangan',        'Undangan',                              'Konfigurabel', 5),
            ('kontrak',         'Kontrak',                               'Konfigurabel', 5)
        ON CONFLICT (tahap_kode) DO NOTHING
    $q$, v_schema);

    -- 2) Hari kerja default untuk tahap yang dipetakan dan masih kosong.
    EXECUTE format($q$
        UPDATE %1$I.md_tahap SET default_day = 5
        WHERE default_day IS NULL
          AND tahap_kode IN ('aanwijzing','evaluasi','klarifikasi_negosiasi','penetapan_pemenang','masa_sanggah','beauty_contest','po_spk')
    $q$, v_schema);

    -- 3) Metode baru per tenant.
    EXECUTE format($q$
        INSERT INTO %1$I.md_metode (instansi_id, metode_kode, metode_nama, metode_deskripsi, metode_urutan)
        VALUES
            (%2$L, 'pengadaan-langsung', 'Pengadaan Langsung', 'Pengadaan langsung (eproc-pid)', 40),
            (%2$L, 'penunjukan-langsung-mitra-bisnis', 'Penunjukan Langsung Mitra Bisnis', 'Penunjukan langsung kepada mitra bisnis (eproc-pid)', 50),
            (%2$L, 'kerjasama-langsung', 'Kerjasama Langsung', 'Kerjasama langsung (eproc-pid)', 60)
        ON CONFLICT (instansi_id, metode_kode) DO NOTHING
    $q$, v_schema, v_instansi);

    -- 4) Pemetaan metode-tahap: (metode, tahap, urutan, wajib, tampil vendor).
    EXECUTE format($q$
        WITH peta(metode_kode, tahap_kode, urutan, wajib, vendor) AS (VALUES
            -- undangan digabung ke pengumuman (lihat skrip 233)
            ('tender-terbatas','pengumuman',1,true,false),
            ('tender-terbatas','aanwijzing',2,true,true),
            ('tender-terbatas','beauty_contest',3,false,true),
            ('tender-terbatas','penawaran_harga',4,true,true),
            ('tender-terbatas','evaluasi',5,true,false),
            ('tender-terbatas','klarifikasi_negosiasi',6,true,true),
            ('tender-terbatas','penetapan_pemenang',7,true,true),
            ('tender-terbatas','masa_sanggah',8,false,true),
            ('tender-terbatas','po_spk',9,false,true),
            ('tender-terbatas','kontrak',10,false,true),

            ('pengadaan-langsung','penawaran_harga',1,false,true),
            ('pengadaan-langsung','klarifikasi_negosiasi',2,false,true),
            ('pengadaan-langsung','po_spk',3,false,true),
            ('pengadaan-langsung','kontrak',4,false,true),

            -- pengumuman di depan (undangan digabung; selaras skrip 233/240)
            ('penunjukan-langsung','pengumuman',1,true,false),
            ('penunjukan-langsung','aanwijzing',2,false,true),
            ('penunjukan-langsung','penawaran_harga',3,false,true),
            ('penunjukan-langsung','klarifikasi_negosiasi',4,true,true),
            ('penunjukan-langsung','po_spk',5,true,true),
            ('penunjukan-langsung','kontrak',6,true,true),

            ('penunjukan-langsung-mitra-bisnis','pengumuman',1,true,false),
            ('penunjukan-langsung-mitra-bisnis','aanwijzing',2,true,true),
            ('penunjukan-langsung-mitra-bisnis','penawaran_harga',3,true,true),
            ('penunjukan-langsung-mitra-bisnis','klarifikasi_negosiasi',4,true,true),
            ('penunjukan-langsung-mitra-bisnis','po_spk',5,true,true),
            ('penunjukan-langsung-mitra-bisnis','kontrak',6,true,true),

            ('kerjasama-langsung','pengumuman',1,true,false),
            ('kerjasama-langsung','aanwijzing',2,true,true),
            ('kerjasama-langsung','penawaran_harga',3,false,true),
            ('kerjasama-langsung','klarifikasi_negosiasi',4,false,true),
            ('kerjasama-langsung','po_spk',5,true,true),
            ('kerjasama-langsung','kontrak',6,true,true)
        )
        INSERT INTO %1$I.md_metode_tahap
            (tenant_id, metode_id, tahap_id, metode_tahap_urutan, metode_tahap_wajib, metode_tahap_tampil_vendor, metode_tahap_default)
        SELECT %2$L::uuid, m.metode_id, t.tahap_id, p.urutan, p.wajib, p.vendor, true
        FROM peta p
        JOIN %1$I.md_metode m ON m.tenant_id = %2$L::uuid AND m.metode_kode = p.metode_kode
        JOIN %1$I.md_tahap t ON t.tahap_kode = p.tahap_kode
        ON CONFLICT DO NOTHING
    $q$, v_schema, v_instansi);

    RAISE NOTICE '145: seed tahap/metode/pemetaan eproc-pid selesai (schema %).', v_schema;
END $$;
