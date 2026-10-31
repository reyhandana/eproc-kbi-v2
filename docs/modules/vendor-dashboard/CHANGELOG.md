# Changelog: vendor-dashboard

## 2026-10-31

### Changed

- Ringkasan live memakai `vendorGet` + `evaluateKelengkapanFromVendorBundle` (katalog kelengkapan, perorangan/badan, email/telepon wajib).
- Status vendor (`draft` / `pending` / `active` / …) dan "Perlu Tindakan" selaras verifikasi profil.
- Tender aktif memakai status paket `PAKET_PENGADAAN_BERJALAN`; kode penyedia dari `vendor_kode`.

## 2026-10-28 — section BERANDA

### Changed
- Menu pindah dari `005;Dashboard` ke `003;BERANDA;ti ti-home/` (skrip `435_menu_home_persona_section_beranda.sql`).

## 2026-10-28 — section Dashboard

### Changed
- Menu pindah dari Portal Vendor ke `005;Dashboard` (`sort_order` 8, skrip `424_menu_vendor-dashboard_ke_dashboard.sql`).

## 2026-10-28 — tenant portal penyedia

### Changed
- Ringkasan memakai `requireVendorActor` (`vendor_user` → `vendor_id` + `tenant_id`), bukan meta sesi JWT.

## 2026-10-27 — kartu sapaan beranda

### Changed
- Header diganti kartu sapaan gradient biru (greeting) dengan kode/status dan tanggal hari ini.

### Removed
- Switch sumber data live/demo di UI.
- Tombol «Lanjutkan Pembaruan Data» di header (lengkapi profil tetap lewat kartu kelengkapan).

## 2026-10-25 — tautan dokumen → profil

### Changed
- Pintasan «Unggah Dokumen» membuka `vendor-profile` (langkah Dokumen Kelengkapan), bukan `vendor-kualifikasi`.

## 2026-10-25 — v0.1

### Added

- Beranda akun penyedia: handler, sumber live/dummy, UI KPI dan tautan ke profil, paket pekerjaan, dan paket saya.
- Registrasi `297_insert_vendor-dashboard_module.sql`. `first_load_module` grup vendor diarahkan ke modul ini oleh skrip `308`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
