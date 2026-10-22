# Changelog: stage-pemasukan-penawaran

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
