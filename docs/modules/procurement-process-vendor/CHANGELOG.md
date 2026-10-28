# Changelog: procurement-process-vendor

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — tenant portal penyedia

### Changed
- Kertas kerja memakai `vendor_user` (`requireVendorActor`) untuk `vendor_id` dan `tenant_id`.

### Fixed
- Kurung penutup blok `.pp-step-status` di CSS (Tailwind/Vite build gagal parse).

## 2026-10-25 — host panel tahap

### Changed
- Pintasan `penawaran_harga` dan `masa_sanggah` tidak lagi membuka `paket-pekerjaan`. Panel Bidding dan Masa Sanggah tertanam di kertas kerja ini dan memanggil `tahap` modul ini.
- Aanwijzing dan Beauty Contest tetap membuka modul proses tahap yang sudah ada.
- Aksi `tahap_*` disalin ke modul ini (skrip `302_procurement-process-vendor_tahap_actions.sql`).

## 2026-10-23 — v0.1

### Added

- Modul kertas kerja pengadaan sisi penyedia: SPEC, registrasi RBAC (`267_insert_procurement-process-vendor_module.sql`), handler `proses_get` (own-data), UI timeline + panel ringkas + pintasan modul kerja.
- Composable `useProcurementProcessVendor` — dibuka dari `paket-pekerjaan` (Ikuti Tahapan) dan akses cepat `dashboard-vendor`.

### Changed

- Pintasan tahap Bidding → `paket-pekerjaan` (modul `vendor-bidding` dihapus).

### Fixed

- (kosong)

### Removed

- (kosong)
