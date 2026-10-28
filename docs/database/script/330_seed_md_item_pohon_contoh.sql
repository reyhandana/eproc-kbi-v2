-- =============================================================================
-- 330 — Contoh katalog md_item bertingkat (banyak)
--
-- Schema target: DB_PG_SCHEMA di apps/api/.env
-- Prasyarat: 186 (md_item), 270 (jenis pengadaan), 327 (pohon)
-- Idempoten: kode cth-* di-refresh; item lama 186/189 hanya dipindah ke kelompok.
-- Jenis pengadaan (Barang, Pekerjaan Konstruksi, Jasa Lainnya, Jasa Konsultansi)
-- tidak disalin ke md_item. Kelompok level atas hanya menyimpan jenis_pengadaan_id.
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
    v_seed int;
    v_ada int;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = v_schema) THEN
        RAISE EXCEPTION 'Schema % tidak ditemukan.', v_schema;
    END IF;
    IF to_regclass(format('%I.md_item', v_schema)) IS NULL THEN
        RAISE EXCEPTION 'Tabel %.md_item tidak ditemukan. Jalankan skrip 186 dan 327 dulu.', v_schema;
    END IF;

    EXECUTE format(
        $sql$ SELECT user_id FROM %I.fw_users ORDER BY CASE WHEN COALESCE(isadmin, 0) <> 0 THEN 0 ELSE 1 END, user_id LIMIT 1 $sql$,
        v_schema
    ) INTO v_actor;

    EXECUTE format(
        $sql$
        SELECT COALESCE(
            (SELECT instansi_id FROM %I.md_jenis_pengadaan ORDER BY jenis_pengadaan_nama LIMIT 1),
            'a19e0300-0000-4000-8000-000000000001'::uuid
        )
        $sql$,
        v_schema
    ) INTO v_instansi;

    CREATE TEMP TABLE _seed_md_item (
        kode text PRIMARY KEY,
        parent_kode text,
        tipe text NOT NULL,
        urut int NOT NULL,
        nama text NOT NULL,
        spes text,
        satuan text,
        harga numeric(18, 2),
        jenis_nama text NOT NULL
    ) ON COMMIT DROP;

    INSERT INTO _seed_md_item (kode, parent_kode, tipe, urut, nama, spes, satuan, harga, jenis_nama) VALUES
        ('cth-brg-ti', NULL, 'kelompok', 1, 'Peralatan TI', NULL, '', 0, 'Barang'),
        ('cth-brg-atk', NULL, 'kelompok', 2, 'Alat tulis kantor', NULL, '', 0, 'Barang'),
        ('cth-brg-fur', NULL, 'kelompok', 3, 'Furnitur', NULL, '', 0, 'Barang'),
        ('cth-brg-elk', NULL, 'kelompok', 4, 'Elektronik kantor', NULL, '', 0, 'Barang'),
        ('cth-brg-konstruksi', NULL, 'kelompok', 5, 'Barang konstruksi', 'Barang, bukan pekerjaan', '', 0, 'Barang'),

        ('cth-brg-ti-kom', 'cth-brg-ti', 'kelompok', 1, 'Komputer', NULL, '', 0, 'Barang'),
        ('cth-brg-ti-peri', 'cth-brg-ti', 'kelompok', 2, 'Periferal', NULL, '', 0, 'Barang'),
        ('cth-brg-ti-jar', 'cth-brg-ti', 'kelompok', 3, 'Jaringan', NULL, '', 0, 'Barang'),
        ('cth-brg-alat-berat', 'cth-brg-konstruksi', 'kelompok', 1, 'Alat berat', NULL, '', 0, 'Barang'),
        ('cth-brg-bahan', 'cth-brg-konstruksi', 'kelompok', 2, 'Bahan bangunan', NULL, '', 0, 'Barang'),

        ('cth-konst-sipil', NULL, 'kelompok', 1, 'Pekerjaan sipil', NULL, '', 0, 'Pekerjaan Konstruksi'),
        ('cth-konst-me', NULL, 'kelompok', 2, 'Mekanikal dan elektrikal', NULL, '', 0, 'Pekerjaan Konstruksi'),
        ('cth-konst-sewa', NULL, 'kelompok', 3, 'Sewa alat berat', NULL, '', 0, 'Pekerjaan Konstruksi'),

        ('cth-jlain-bersih', NULL, 'kelompok', 1, 'Kebersihan', NULL, '', 0, 'Jasa Lainnya'),
        ('cth-jlain-aman', NULL, 'kelompok', 2, 'Pengamanan', NULL, '', 0, 'Jasa Lainnya'),
        ('cth-jlain-makan', NULL, 'kelompok', 3, 'Konsumsi', NULL, '', 0, 'Jasa Lainnya'),
        ('cth-jlain-rawat', NULL, 'kelompok', 4, 'Pemeliharaan', NULL, '', 0, 'Jasa Lainnya'),

        ('cth-konsul-ti', NULL, 'kelompok', 1, 'Konsultansi TI', NULL, '', 0, 'Jasa Konsultansi'),
        ('cth-konsul-mgt', NULL, 'kelompok', 2, 'Konsultansi manajemen', NULL, '', 0, 'Jasa Konsultansi'),
        ('cth-konsul-studi', NULL, 'kelompok', 3, 'Studi dan perencanaan', NULL, '', 0, 'Jasa Konsultansi'),
        ('cth-konsul-latih', NULL, 'kelompok', 4, 'Pelatihan', NULL, '', 0, 'Jasa Konsultansi'),

        ('cth-pc-desktop', 'cth-brg-ti-kom', 'item', 1, 'PC desktop kantor', 'Intel Core i5, RAM 16 GB, SSD 512 GB, Windows 11 Pro', 'unit', 9800000, 'Barang'),
        ('cth-pc-mini', 'cth-brg-ti-kom', 'item', 2, 'Mini PC', 'Core i5, RAM 16 GB, SSD 512 GB, VESA mount', 'unit', 7200000, 'Barang'),
        ('cth-pc-aio', 'cth-brg-ti-kom', 'item', 3, 'PC all-in-one 24 inci', 'Core i5, RAM 16 GB, layar IPS', 'unit', 11200000, 'Barang'),
        ('cth-pc-workstation', 'cth-brg-ti-kom', 'item', 4, 'Workstation desain', 'Core i7, RAM 32 GB, SSD 1 TB, GPU 8 GB', 'unit', 28500000, 'Barang'),
        ('cth-pc-server', 'cth-brg-ti-kom', 'item', 5, 'Server rak 1U', '2x Xeon, RAM 64 GB, SSD RAID', 'unit', 42000000, 'Barang'),
        ('cth-pc-tablet', 'cth-brg-ti-kom', 'item', 6, 'Tablet lapangan 10 inci', 'Android, RAM 6 GB, casing rugged', 'unit', 6500000, 'Barang'),

        ('cth-mon-24', 'cth-brg-ti-peri', 'item', 1, 'Monitor LED 24 inci', 'FHD IPS, HDMI', 'unit', 2100000, 'Barang'),
        ('cth-prn-laser', 'cth-brg-ti-peri', 'item', 2, 'Printer laser A4', 'Mono, duplex, jaringan', 'unit', 3200000, 'Barang'),
        ('cth-prn-warna', 'cth-brg-ti-peri', 'item', 3, 'Printer warna A3', 'Laser warna, jaringan', 'unit', 8900000, 'Barang'),
        ('cth-scan-adf', 'cth-brg-ti-peri', 'item', 4, 'Scanner ADF', '40 ppm, duplex', 'unit', 4500000, 'Barang'),
        ('cth-webcam', 'cth-brg-ti-peri', 'item', 5, 'Webcam rapat', '1080p, mikrofon', 'unit', 750000, 'Barang'),
        ('cth-headset', 'cth-brg-ti-peri', 'item', 6, 'Headset kantor', 'USB, noise cancelling', 'unit', 650000, 'Barang'),
        ('cth-ups-pc', 'cth-brg-ti-peri', 'item', 7, 'UPS 1200 VA', 'Untuk satu PC + monitor', 'unit', 1450000, 'Barang'),
        ('cth-dock', 'cth-brg-ti-peri', 'item', 8, 'Docking USB-C', 'HDMI, LAN, USB 3', 'unit', 1850000, 'Barang'),

        ('cth-sw-24', 'cth-brg-ti-jar', 'item', 1, 'Switch managed 24 port', 'Gigabit, 4 SFP', 'unit', 6500000, 'Barang'),
        ('cth-sw-48', 'cth-brg-ti-jar', 'item', 2, 'Switch managed 48 port', 'Gigabit, PoE+', 'unit', 14500000, 'Barang'),
        ('cth-ap-wifi', 'cth-brg-ti-jar', 'item', 3, 'Access point Wi-Fi 6', 'Indoor, PoE', 'unit', 2800000, 'Barang'),
        ('cth-utp', 'cth-brg-ti-jar', 'item', 4, 'Kabel UTP Cat6', 'Box 305 meter', 'box', 1650000, 'Barang'),
        ('cth-rack', 'cth-brg-ti-jar', 'item', 5, 'Rak server 42U', 'Dengan PDU dan kipas', 'unit', 18500000, 'Barang'),
        ('cth-ups-3k', 'cth-brg-ti-jar', 'item', 6, 'UPS 3 kVA', 'Online, untuk rak server', 'unit', 12500000, 'Barang'),
        ('cth-fw', 'cth-brg-ti-jar', 'item', 7, 'Firewall kantor', 'Throughput 1 Gbps', 'unit', 22000000, 'Barang'),
        ('cth-sfp', 'cth-brg-ti-jar', 'item', 8, 'Modul SFP 1G', 'Multimode, isi 2', 'pak', 950000, 'Barang'),

        ('cth-amplop', 'cth-brg-atk', 'item', 1, 'Amplop coklat folio', 'Isi 100 lembar', 'pak', 45000, 'Barang'),
        ('cth-ordner', 'cth-brg-atk', 'item', 2, 'Ordner besar', 'Lever arch, folio', 'unit', 28000, 'Barang'),
        ('cth-spidol', 'cth-brg-atk', 'item', 3, 'Spidol whiteboard', 'Hitam, isi 12', 'box', 96000, 'Barang'),
        ('cth-sticky', 'cth-brg-atk', 'item', 4, 'Sticky notes', '76×76 mm, isi 12 pad', 'pak', 42000, 'Barang'),
        ('cth-tinta', 'cth-brg-atk', 'item', 5, 'Tinta stempel', 'Biru, 30 ml', 'botol', 18000, 'Barang'),
        ('cth-penggaris', 'cth-brg-atk', 'item', 6, 'Penggaris besi 30 cm', 'Stainless', 'unit', 15000, 'Barang'),
        ('cth-gunting', 'cth-brg-atk', 'item', 7, 'Gunting kantor', '8 inci', 'unit', 22000, 'Barang'),
        ('cth-lakban', 'cth-brg-atk', 'item', 8, 'Lakban bening', '48 mm, isi 6', 'pak', 54000, 'Barang'),
        ('cth-clip', 'cth-brg-atk', 'item', 9, 'Binder clip', '32 mm, isi 12', 'box', 18000, 'Barang'),
        ('cth-nota', 'cth-brg-atk', 'item', 10, 'Buku nota', 'A5, 100 lembar', 'buah', 12000, 'Barang'),

        ('cth-meja-rapat', 'cth-brg-fur', 'item', 1, 'Meja rapat 240 cm', 'HPL, kaki besi', 'unit', 4500000, 'Barang'),
        ('cth-kursi-tamu', 'cth-brg-fur', 'item', 2, 'Kursi tamu', 'Busa high density, kain', 'unit', 1250000, 'Barang'),
        ('cth-partisi', 'cth-brg-fur', 'item', 3, 'Partisi kantor', '120×160 cm, rangka aluminium', 'unit', 1850000, 'Barang'),
        ('cth-rak', 'cth-brg-fur', 'item', 4, 'Rak arsip besi', '5 susun, adjustable', 'unit', 980000, 'Barang'),
        ('cth-sofa', 'cth-brg-fur', 'item', 5, 'Sofa ruang tunggu', '3 dudukan', 'unit', 5200000, 'Barang'),
        ('cth-meja-resepsionis', 'cth-brg-fur', 'item', 6, 'Meja resepsionis', '180 cm, dengan laci', 'unit', 3800000, 'Barang'),

        ('cth-ac-2pk', 'cth-brg-elk', 'item', 1, 'AC split 2 PK', 'Inverter, termasuk remote', 'unit', 7500000, 'Barang'),
        ('cth-dispenser', 'cth-brg-elk', 'item', 2, 'Dispenser panas dingin', 'Galon bawah', 'unit', 1850000, 'Barang'),
        ('cth-kulkas', 'cth-brg-elk', 'item', 3, 'Kulkas 1 pintu', '180 liter', 'unit', 3200000, 'Barang'),
        ('cth-proyektor', 'cth-brg-elk', 'item', 4, 'Proyektor rapat', '4000 lumen, HDMI', 'unit', 8900000, 'Barang'),
        ('cth-tv-55', 'cth-brg-elk', 'item', 5, 'TV 55 inci', '4K, untuk ruang rapat', 'unit', 7800000, 'Barang'),
        ('cth-sound', 'cth-brg-elk', 'item', 6, 'Speaker portable', 'Bluetooth, untuk acara kecil', 'unit', 1450000, 'Barang'),

        ('cth-excavator', 'cth-brg-alat-berat', 'item', 1, 'Excavator 20 ton', 'Bucket standar, tahun produksi baru', 'unit', 1850000000, 'Barang'),
        ('cth-bulldozer', 'cth-brg-alat-berat', 'item', 2, 'Bulldozer', 'Kelas 15 ton', 'unit', 2100000000, 'Barang'),
        ('cth-dumptruck', 'cth-brg-alat-berat', 'item', 3, 'Dump truck', 'Kapasitas 20 m3', 'unit', 950000000, 'Barang'),
        ('cth-crane', 'cth-brg-alat-berat', 'item', 4, 'Mobile crane 25 ton', 'Termasuk sertifikat', 'unit', 2750000000, 'Barang'),
        ('cth-roller', 'cth-brg-alat-berat', 'item', 5, 'Vibro roller', '10 ton', 'unit', 780000000, 'Barang'),
        ('cth-concrete-pump', 'cth-brg-alat-berat', 'item', 6, 'Concrete pump', 'Boom 32 meter', 'unit', 3200000000, 'Barang'),

        ('cth-semen', 'cth-brg-bahan', 'item', 1, 'Semen portland', '50 kg per sak', 'sak', 72000, 'Barang'),
        ('cth-besi', 'cth-brg-bahan', 'item', 2, 'Besi beton ulir', 'Diameter 12 mm, per batang 12 m', 'batang', 98000, 'Barang'),
        ('cth-pasir', 'cth-brg-bahan', 'item', 3, 'Pasir pasang', 'Per m3, diantar lokasi', 'm3', 285000, 'Barang'),
        ('cth-keramik', 'cth-brg-bahan', 'item', 4, 'Keramik lantai 60×60', 'Per dus, mutu KW1', 'dus', 185000, 'Barang'),
        ('cth-cat', 'cth-brg-bahan', 'item', 5, 'Cat tembok interior', 'Pail 20 kg', 'pail', 650000, 'Barang'),
        ('cth-kaca', 'cth-brg-bahan', 'item', 6, 'Kaca bening 5 mm', 'Per m2', 'm2', 175000, 'Barang'),
        ('cth-plywood', 'cth-brg-bahan', 'item', 7, 'Triplek 9 mm', '122×244 cm', 'lembar', 145000, 'Barang'),
        ('cth-genteng', 'cth-brg-bahan', 'item', 8, 'Genteng beton', 'Per biji', 'biji', 8500, 'Barang'),

        ('cth-galian', 'cth-konst-sipil', 'item', 1, 'Galian tanah biasa', 'Termasuk buang ke luar lokasi', 'm3', 185000, 'Pekerjaan Konstruksi'),
        ('cth-pondasi', 'cth-konst-sipil', 'item', 2, 'Pondasi batu kali', '1:4, termasuk pasangan', 'm3', 1250000, 'Pekerjaan Konstruksi'),
        ('cth-ready-mix', 'cth-konst-sipil', 'item', 3, 'Beton ready mix K-300', 'Diantar site', 'm3', 1150000, 'Pekerjaan Konstruksi'),
        ('cth-bata', 'cth-konst-sipil', 'item', 4, 'Pasangan bata merah', '1:4, tebal 1/2 bata', 'm2', 185000, 'Pekerjaan Konstruksi'),
        ('cth-plester', 'cth-konst-sipil', 'item', 5, 'Plesteran dinding', 'Acian halus', 'm2', 95000, 'Pekerjaan Konstruksi'),
        ('cth-cat-dinding', 'cth-konst-sipil', 'item', 6, 'Pengecatan dinding', '2 lapis, interior', 'm2', 45000, 'Pekerjaan Konstruksi'),
        ('cth-rabat', 'cth-konst-sipil', 'item', 7, 'Rabat beton', 'Tebal 10 cm, K-225', 'm2', 275000, 'Pekerjaan Konstruksi'),
        ('cth-pagar', 'cth-konst-sipil', 'item', 8, 'Pagar panel beton', 'Termasuk kolom', 'm', 850000, 'Pekerjaan Konstruksi'),

        ('cth-inst-listrik', 'cth-konst-me', 'item', 1, 'Instalasi listrik gedung', 'Titik lampu dan stop kontak', 'ls', 185000000, 'Pekerjaan Konstruksi'),
        ('cth-panel-mdp', 'cth-konst-me', 'item', 2, 'Panel MDP', 'Termasuk pemasangan', 'unit', 45000000, 'Pekerjaan Konstruksi'),
        ('cth-plumbing', 'cth-konst-me', 'item', 3, 'Instalasi plumbing', 'Air bersih dan kotor', 'ls', 75000000, 'Pekerjaan Konstruksi'),
        ('cth-hydrant', 'cth-konst-me', 'item', 4, 'Sistem hydrant', 'Dalam gedung', 'ls', 120000000, 'Pekerjaan Konstruksi'),
        ('cth-ac-central', 'cth-konst-me', 'item', 5, 'Instalasi AC central', 'Termasuk ducting', 'ls', 250000000, 'Pekerjaan Konstruksi'),
        ('cth-genset-inst', 'cth-konst-me', 'item', 6, 'Instalasi genset', 'Pondasi, kabel, panel ATS', 'ls', 95000000, 'Pekerjaan Konstruksi'),

        ('cth-sewa-exc', 'cth-konst-sewa', 'item', 1, 'Sewa excavator dan operator', '20 ton, bahan bakar penyewa', 'jam', 450000, 'Pekerjaan Konstruksi'),
        ('cth-sewa-crane', 'cth-konst-sewa', 'item', 2, 'Sewa mobile crane', '25 ton, termasuk operator', 'jam', 650000, 'Pekerjaan Konstruksi'),
        ('cth-sewa-dt', 'cth-konst-sewa', 'item', 3, 'Sewa dump truck', 'Kapasitas 20 m3', 'hari', 1800000, 'Pekerjaan Konstruksi'),
        ('cth-sewa-roller', 'cth-konst-sewa', 'item', 4, 'Sewa vibro roller', '10 ton, termasuk operator', 'hari', 2200000, 'Pekerjaan Konstruksi'),
        ('cth-sewa-dozer', 'cth-konst-sewa', 'item', 5, 'Sewa bulldozer', 'Termasuk operator', 'jam', 750000, 'Pekerjaan Konstruksi'),

        ('cth-cuci-kaca', 'cth-jlain-bersih', 'item', 1, 'Pembersihan kaca gedung', 'Fasad, bulanan', 'bulan', 8500000, 'Jasa Lainnya'),
        ('cth-sampah', 'cth-jlain-bersih', 'item', 2, 'Pengelolaan sampah', 'Angkut harian', 'bulan', 4500000, 'Jasa Lainnya'),
        ('cth-pest', 'cth-jlain-bersih', 'item', 3, 'Pest control', 'Area kantor', 'bulan', 2500000, 'Jasa Lainnya'),
        ('cth-taman', 'cth-jlain-bersih', 'item', 4, 'Perawatan taman', 'Pangkas dan siram', 'bulan', 6000000, 'Jasa Lainnya'),
        ('cth-karpet', 'cth-jlain-bersih', 'item', 5, 'Cuci karpet kantor', 'Per m2', 'm2', 25000, 'Jasa Lainnya'),

        ('cth-satpam-event', 'cth-jlain-aman', 'item', 1, 'Pengamanan acara', '4 personil per hari', 'hari', 3500000, 'Jasa Lainnya'),
        ('cth-cctv-monitor', 'cth-jlain-aman', 'item', 2, 'Pemantauan CCTV', 'Operator 12 jam', 'bulan', 7500000, 'Jasa Lainnya'),
        ('cth-patrol', 'cth-jlain-aman', 'item', 3, 'Patroli keliling', '2 personil, malam', 'bulan', 9000000, 'Jasa Lainnya'),

        ('cth-coffee', 'cth-jlain-makan', 'item', 1, 'Coffee break', 'Snack dan minuman per orang', 'orang', 35000, 'Jasa Lainnya'),
        ('cth-nasi-kotak', 'cth-jlain-makan', 'item', 2, 'Nasi kotak', 'Nasi, lauk, sayur, air mineral', 'orang', 55000, 'Jasa Lainnya'),
        ('cth-prassmanan', 'cth-jlain-makan', 'item', 3, 'Prasmanan rapat', 'Minimal 30 porsi', 'orang', 85000, 'Jasa Lainnya'),

        ('cth-mt-ac', 'cth-jlain-rawat', 'item', 1, 'Perawatan AC split', 'Cuci dan cek freon', 'unit', 250000, 'Jasa Lainnya'),
        ('cth-mt-genset', 'cth-jlain-rawat', 'item', 2, 'Perawatan genset', 'Bulanan, termasuk uji beban ringan', 'bulan', 3500000, 'Jasa Lainnya'),
        ('cth-mt-lift', 'cth-jlain-rawat', 'item', 3, 'Perawatan lift', 'Kontrak bulanan', 'bulan', 4500000, 'Jasa Lainnya'),
        ('cth-mt-panel', 'cth-jlain-rawat', 'item', 4, 'Pemeriksaan panel listrik', 'Termografi', 'paket', 7500000, 'Jasa Lainnya'),

        ('cth-analisis', 'cth-konsul-ti', 'item', 1, 'Analisis kebutuhan sistem', 'Onsite, laporan tertulis', 'hari', 2750000, 'Jasa Konsultansi'),
        ('cth-desain', 'cth-konsul-ti', 'item', 2, 'Desain arsitektur sistem', 'Dokumen arsitektur', 'hari', 3200000, 'Jasa Konsultansi'),
        ('cth-pendampingan', 'cth-konsul-ti', 'item', 3, 'Pendampingan implementasi', 'Tenaga ahli onsite', 'hari', 2500000, 'Jasa Konsultansi'),
        ('cth-audit-ti', 'cth-konsul-ti', 'item', 4, 'Audit teknologi informasi', 'Laporan temuan dan rekomendasi', 'paket', 85000000, 'Jasa Konsultansi'),
        ('cth-pm-ti', 'cth-konsul-ti', 'item', 5, 'Manajemen proyek TI', 'Project manager', 'bulan', 35000000, 'Jasa Konsultansi'),

        ('cth-sop', 'cth-konsul-mgt', 'item', 1, 'Penyusunan SOP', 'Sampai 10 proses bisnis', 'paket', 45000000, 'Jasa Konsultansi'),
        ('cth-kajian-org', 'cth-konsul-mgt', 'item', 2, 'Kajian organisasi', 'Struktur dan uraian jabatan', 'paket', 65000000, 'Jasa Konsultansi'),
        ('cth-risiko', 'cth-konsul-mgt', 'item', 3, 'Manajemen risiko', 'Register risiko dan mitigasi', 'paket', 40000000, 'Jasa Konsultansi'),
        ('cth-bisnis', 'cth-konsul-mgt', 'item', 4, 'Penyusunan rencana bisnis', 'Horizon 3 tahun', 'paket', 55000000, 'Jasa Konsultansi'),

        ('cth-fs', 'cth-konsul-studi', 'item', 1, 'Studi kelayakan', 'Teknis, keuangan, dan hukum', 'paket', 125000000, 'Jasa Konsultansi'),
        ('cth-ded', 'cth-konsul-studi', 'item', 2, 'Detail engineering design', 'Gambar dan RAB', 'paket', 180000000, 'Jasa Konsultansi'),
        ('cth-amdal', 'cth-konsul-studi', 'item', 3, 'Penyusunan Amdal', 'Sampai dokumen final', 'paket', 95000000, 'Jasa Konsultansi'),
        ('cth-pengawasan', 'cth-konsul-studi', 'item', 4, 'Pengawasan konstruksi', 'Tenaga pengawas', 'bulan', 45000000, 'Jasa Konsultansi'),
        ('cth-qs', 'cth-konsul-studi', 'item', 5, 'Quantity surveyor', 'Opname dan sertifikat pembayaran', 'bulan', 28000000, 'Jasa Konsultansi'),

        ('cth-latih-pengadaan', 'cth-konsul-latih', 'item', 1, 'Pelatihan pengadaan', 'Fasilitator dan modul, maks. 25 peserta', 'sesi', 12000000, 'Jasa Konsultansi'),
        ('cth-latih-pimpin', 'cth-konsul-latih', 'item', 2, 'Workshop kepemimpinan', '2 hari', 'sesi', 15000000, 'Jasa Konsultansi'),
        ('cth-latih-keu', 'cth-konsul-latih', 'item', 3, 'Pelatihan keuangan', '1 hari, modul tercetak', 'sesi', 10000000, 'Jasa Konsultansi');

    SELECT count(*) INTO v_seed FROM _seed_md_item;

    EXECUTE format(
        $sql$
        INSERT INTO %I.md_item (
            instansi_id, item_kode, item_nama, item_spesifikasi, item_satuan, item_harga_satuan,
            item_aktif, item_tipe, item_urut, parent_item_id, jenis_pengadaan_id,
            created_by, updated_by, created_at, updated_at
        )
        SELECT
            %L::uuid,
            s.kode,
            s.nama,
            NULLIF(s.spes, ''),
            COALESCE(s.satuan, ''),
            COALESCE(s.harga, 0),
            1,
            s.tipe,
            s.urut,
            NULL,
            j.jenis_pengadaan_id,
            %L,
            %L,
            NOW(),
            NOW()
        FROM _seed_md_item s
        JOIN %I.md_jenis_pengadaan j
          ON j.instansi_id = %L::uuid
         AND j.jenis_pengadaan_nama = s.jenis_nama
        ON CONFLICT (instansi_id, item_kode) DO UPDATE SET
            item_nama = EXCLUDED.item_nama,
            item_spesifikasi = EXCLUDED.item_spesifikasi,
            item_satuan = EXCLUDED.item_satuan,
            item_harga_satuan = EXCLUDED.item_harga_satuan,
            item_aktif = 1,
            item_tipe = EXCLUDED.item_tipe,
            item_urut = EXCLUDED.item_urut,
            jenis_pengadaan_id = EXCLUDED.jenis_pengadaan_id,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        $sql$,
        v_schema,
        v_instansi,
        v_actor,
        v_actor,
        v_schema,
        v_instansi
    );

    EXECUTE format(
        $sql$
        SELECT count(*) FROM %I.md_item
        WHERE tenant_id = %L::uuid AND item_kode LIKE 'cth-%%'
        $sql$,
        v_schema,
        v_instansi
    ) INTO v_ada;

    IF v_ada < v_seed THEN
        RAISE EXCEPTION 'Contoh tidak lengkap (% dari % baris). Nama jenis pengadaan tidak cocok.', v_ada, v_seed;
    END IF;

    EXECUTE format(
        $sql$
        UPDATE %I.md_item AS child
        SET parent_item_id = parent.item_id,
            jenis_pengadaan_id = parent.jenis_pengadaan_id,
            updated_at = NOW()
        FROM _seed_md_item s
        JOIN %I.md_item AS parent
          ON parent.instansi_id = %L::uuid
         AND parent.item_kode = s.parent_kode
        WHERE child.instansi_id = %L::uuid
          AND child.item_kode = s.kode
          AND COALESCE(s.parent_kode, '') <> ''
        $sql$,
        v_schema,
        v_schema,
        v_instansi,
        v_instansi
    );

    -- Item lama tetap ada; hanya digantung ke kelompok agar pohon tidak dobel.
    EXECUTE format(
        $sql$
        UPDATE %I.md_item AS child
        SET parent_item_id = parent.item_id,
            jenis_pengadaan_id = parent.jenis_pengadaan_id,
            item_tipe = 'item',
            item_urut = map.urut,
            updated_at = NOW()
        FROM (
            VALUES
                ('ltp-std', 'cth-brg-ti-kom', 20),
                ('ltp-std-14', 'cth-brg-ti-kom', 21),
                ('ltp-std-15', 'cth-brg-ti-kom', 22),
                ('mnt-led-27', 'cth-brg-ti-peri', 20),
                ('mtr-wireless', 'cth-brg-ti-peri', 21),
                ('kbd-mechanical', 'cth-brg-ti-peri', 22),
                ('sup-toner-hp-410', 'cth-brg-ti-peri', 23),
                ('krt-a4', 'cth-brg-atk', 20),
                ('atk-kertas-a4', 'cth-brg-atk', 21),
                ('atk-kertas-f4', 'cth-brg-atk', 22),
                ('atk-pulpen-gel', 'cth-brg-atk', 23),
                ('atk-map-plastik', 'cth-brg-atk', 24),
                ('atk-stapler-jumbo', 'cth-brg-atk', 25),
                ('furn-meja-120', 'cth-brg-fur', 20),
                ('furn-kursi-ergo', 'cth-brg-fur', 21),
                ('furn-lemari-4p', 'cth-brg-fur', 22),
                ('jsa-kebersihan', 'cth-jlain-bersih', 20),
                ('jsa-security', 'cth-jlain-aman', 20),
                ('ksn-snack-rapat', 'cth-jlain-makan', 20),
                ('ksn-makan-siang', 'cth-jlain-makan', 21),
                ('jsa-kons-it', 'cth-konsul-ti', 20),
                ('jasa-kons', 'cth-konsul-ti', 21),
                ('jsa-pelatihan', 'cth-konsul-latih', 20)
        ) AS map(kode, parent_kode, urut)
        JOIN %I.md_item AS parent
          ON parent.instansi_id = %L::uuid
         AND parent.item_kode = map.parent_kode
        WHERE child.instansi_id = %L::uuid
          AND child.item_kode = map.kode
        $sql$,
        v_schema,
        v_schema,
        v_instansi,
        v_instansi
    );

    RAISE NOTICE '330: % baris contoh pohon md_item untuk tenant %.', v_seed, v_instansi;
END $$;
