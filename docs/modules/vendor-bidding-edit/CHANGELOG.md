# Changelog: vendor-bidding-edit

## 2026-10-31 — syarat profil pada penawaran

### Changed
- Pilihan "simpan ke kelengkapan" menandai syarat yang sudah terpenuhi dari profil. Memilih yang sudah terpenuhi menautkan berkas profil, tanpa membuat versi baru.

## 2026-10-30

### Added

- Form penawaran dapat menyimpan berkas ke kelengkapan profil bila syaratnya profil-atau-unggah. Versi baru menunggu tinjauan dan tidak mengubah status penyedia yang sudah aktif.

## 2026-10-23

### Changed

- Pembuka daftar `vendor-bidding` dihapus; form tetap dibuka dari `paket-pekerjaan` / `procurement-process-vendor`.

### Added

- Modul `vendor-bidding-edit`: form kirim/revisi penawaran, skrip `265_insert_bidding_split_modules.sql`.
