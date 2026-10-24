# Changelog: contract-progress

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-24 — Daftar dan dialog

### Changed

- Halaman daftar milestone. Laporan, verifikasi, milestone, dan bobot dibuka sebagai dialog.

## 2026-10-24 — Verifikasi Fase 1

### Added

- (kosong)

### Changed

- Verifikasi bersama hub `contract`: tes `eprocContractProgressHelpers` dan `form-rules` lulus. Checklist smoke (milestone 60/40, ajukan, verifikasi diterima) ada di `docs/modules/contract/CHANGELOG.md`. Belum dijalankan di UI karena belum ada baris kontrak.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — v0.1

### Added

- Modul `contract-progress`: daftar milestone, susunan bobot, pengajuan laporan, dan panel verifikasi.
- Aturan murni: bobot aktif 100%, kumulatif tersahkan maksimal 100%, versi baru setelah laporan diputuskan, progres resmi hanya dari laporan disahkan.
- Notifikasi pengajuan ke pengawas teknis dan permintaan revisi ke penyedia.
- Registrasi RBAC `docs/database/script/281_insert_contract-progress_module.sql` (belum dieksekusi).
- Tab Progres pada hub `contract` membuka modul ini.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
