# Changelog: stage-bidding

## 2026-10-31 — pemenuhan syarat profil

### Added
- Pemeriksaan penawaran menampilkan syarat yang sudah ada di profil dan yang masih perlu diunggah. Keputusan kualifikasi tidak mengubah status tinjauan berkas profil.

## 2026-10-23 — UI panitia only

### Changed
- List dan detail bawaan hanya alur **panitia** (cabang UI penyedia dihapus). Kirim penawaran vendor → `vendor-bidding-edit` / `paket-pekerjaan` (modul `vendor-bidding` dihapus).

### Removed
- `SphFormDialog` dan prop `autoOpenKirim` dari detail stage (khusus alur vendor).

## 2026-10-23 — arsitektur pecah modul + kerahasiaan

### Changed
- Arsitektur target: panitia di `stage-bidding` (+ pemeriksaan di `stage-bidding-edit`); vendor di `paket-pekerjaan` / `procurement-process-vendor` (+ form `vendor-bidding-edit`); jadwal/skema/kerahasiaan di `procurement-process`.
- Mode **terbuka** (`bidding_pengaturan_kerahasiaan`): penawaran tidak disegel saat submit; isi terlihat panitia tanpa ritual pembukaan.
- Evaluasi: 1 amplop → satu evaluasi setelah Bidding; 2 amplop → Evaluasi lalu Evaluasi Harga (gate unseal harga di awal Evaluasi Harga) — gelombang evaluasi terpisah.

## 2026-10-23 — module_id stage-bidding

### Changed
- `module_id` diganti dari `stage-pemasukan-penawaran` menjadi **`stage-bidding`**. Modul mesin ronde e-Bidding lama dihapus — satu modul Bidding. Data lama di-update skrip `262_rename_stage-pemasukan-penawaran_to_stage-bidding.sql`.

## 2026-10-23 — nama tahap Bidding

### Changed
- Nama tahap `penawaran_harga` dan judul modul diubah dari Pemasukan SPH / Pemasukan Penawaran menjadi **Bidding** (skrip `261_rename_tahap_pemasukan_sph_to_bidding.sql`). `module_id` tetap `stage-pemasukan-penawaran`.

## 2026-10-22 — tautan ke kertas kerja

### Added
- Aksi kebab **Buka kertas kerja** pada daftar (membuka `procurement-process` untuk paket baris). Modul tetap menerima `payload.paket_tahap_id` dari panel kertas kerja.


## 2026-10-22 — nomor baris daftar

### Added
- Kolom **No** (nomor urut lintas halaman) pada daftar tahap.

### Changed
- Rapikan atribut `DataTable` / pemisah teks sekunder (·).


## 2026-10-22

### Changed
- `module_id` diganti menjadi `stage-pemasukan-penawaran` (label menu tidak berubah).

## 2026-10-14 (rincian harga penyedia)

### Added
- Penyedia dapat mengisi rincian harga (nama, spesifikasi, wilayah, qty, satuan, harga satuan) saat kirim penawaran: isi dari item paket (tanpa HPS), tambah baris, impor Excel/CSV, unduh template. Bila rincian diisi, harga penawaran = total rincian dihitung server; tanpa rincian, harga manual seperti sebelumnya. Rincian sendiri tampil di detail penawaran penyedia.
- Aksi `penawaran_rincian_import` dan `penawaran_rincian_template` (khusus vendor) + skrip `179_pemasukan_penawaran_rincian_penyedia.sql`.

## 2026-10-14

### Added
- Modul baru `pemasukan-penawaran` (menu sendiri): daftar tahap SPH per paket (kartu ringkasan, filter tahun/status/cari, urut server, paginasi, export CSV, kolom aksi) + detail untuk panitia (peserta, buka penawaran, wizard pemeriksaan) dan penyedia (ronde, kirim/perbarui penawaran, status pemeriksaan).
- Skrip `173_register_pemasukan_penawaran_module.sql`: registrasi modul, aksi, hak (developer + tim-pengadaan tanpa `submit`/`dokumen_upload`, vendor own-data), tautan `md_tahap_module`.

### Changed
- Logika SPH panitia dipindah dari `paket/stages/penawaran_harga/{service,helpers}.ts` ke `_shared/eprocPenawaranService.ts` / `eprocPenawaranHelpers.ts` (file lama re-export). Layanan kini juga melayani penyedia (daftar, detail, kirim penawaran, unggah dokumen) dengan validasi yang sama seperti sisi penyedia lama.
- Tautan "Buka Pemasukan Penawaran" di panel tahap detail paket (sebelumnya ke modul `stage-bidding`).
- Notifikasi penawaran masuk membuka modul `stage-pemasukan-penawaran`.

### Fixed
- (kosong)

### Removed
- (kosong)
