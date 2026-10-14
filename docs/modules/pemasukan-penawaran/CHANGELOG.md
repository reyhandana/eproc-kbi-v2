# Changelog: pemasukan-penawaran

## 2026-10-14

### Added
- Modul baru `pemasukan-penawaran` (menu sendiri): daftar tahap SPH per paket (kartu ringkasan, filter tahun/status/cari, urut server, paginasi, export CSV, kolom aksi) + detail untuk panitia (peserta, buka penawaran, wizard pemeriksaan) dan penyedia (ronde, kirim/perbarui penawaran, status pemeriksaan).
- Skrip `173_register_pemasukan_penawaran_module.sql`: registrasi modul, aksi, hak (developer + tim-pengadaan tanpa `submit`/`dokumen_upload`, vendor own-data), tautan `md_tahap_module`.

### Changed
- Logika SPH panitia dipindah dari `paket/stages/penawaran_harga/{service,helpers}.ts` ke `_shared/eprocPenawaranService.ts` / `eprocPenawaranHelpers.ts` (file lama re-export). Layanan kini juga melayani penyedia (daftar, detail, kirim penawaran, unggah dokumen) dengan validasi yang sama seperti sisi penyedia lama.
- Tautan "Buka Pemasukan Penawaran" di panel tahap detail paket (sebelumnya ke modul `bidding`).
- Notifikasi penawaran masuk membuka modul `pemasukan-penawaran`.

### Fixed
- (kosong)

### Removed
- (kosong)
