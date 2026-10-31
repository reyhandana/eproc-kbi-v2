# Changelog: master-persyaratan

## 2026-10-31 — ikon menu

### Fixed

- Ikon sidebar `fw_modules.icon` dari `ti ti-list-check` (glyph tidak ada di subset Tabler) ke `ti ti-file-check`. Skrip `471_fix_master_persyaratan_menu_icon.sql`.

## 2026-10-31 — tautan jenis dokumen

### Added

- Pilihan jenis dokumen pada persyaratan profil-atau-unggah dan unggah saat tender. Nilai yang disimpan adalah `jenis_dokumen_kode`, bukan kode persyaratan.

## 2026-10-30 — laporan keuangan audited

### Added
- Persyaratan `REQ_LK_AUDIT` (Laporan Keuangan Audited), sumber profil atau unggah, hanya terpenuhi oleh kelengkapan audited. Skrip `466_vendor_keuangan_audited.sql`.

## 2026-10-30

### Changed

- Dialog tambah dan ubah persyaratan, termasuk pemetaan ke kelengkapan penyedia.
- Daftar memakai chrome yang sama dengan modul request: breadcrumb, filter, tabel, dan paginasi.

### Added

- Katalog persyaratan tender dan pemetaan ke kelengkapan penyedia.

### Changed

- (tidak ada)

### Fixed

- (tidak ada)

### Removed

- (tidak ada)
