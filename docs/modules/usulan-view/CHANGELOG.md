# Changelog: usulan-view

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-08 — picklist RUP

### Changed

- Ringkasan menampilkan **Rencana Umum Pengadaan** di atas identitas.

## 2026-09-08 — tanpa tim & penyedia

### Removed

- Tab dan KPI Tim / Penyedia.

## 2026-09-08 — metode opsional

### Changed

- Ringkasan menampilkan metode kosong bila unit belum mengusulkan.

## 2026-09-08 — identitas & anggaran

### Changed

- Tab Ringkasan menampilkan seluruh field identitas/anggaran/pelaksanaan.

## 2026-09-08 — multi ruang lingkup

### Changed

- Tab Lingkup menampilkan kartu ruang lingkup + tabel rincian + justifikasi + total HPS.

## 2026-09-08 — v0.1

### Added

- Modul profil baca usulan (`onmenu=0`, tab multi-instance).
- Layout hero + KPI + tab Ringkasan / Lingkup / Lampiran / Tim / Penyedia.
- Action `usulan_get`, `usulan_submit`, `usulan_dokumen_list`.
- Registrasi RBAC `docs/database/script/080_insert_usulan-edit_usulan-view_modules.sql`.
- Composable `useUsulanView`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
