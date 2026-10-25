# Changelog: master-metode

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-23 — layout list seperti stage-pengumuman

### Changed

- Halaman daftar memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu filter, `DataTable` native, aksi ikon + kebab, pager bernomor) lewat `EprocMasterPage`.

## 2026-09-10 — Rename module_id

### Changed

- module_id / folder diganti dari `master-data-*` menjadi `master-*` (selaras konvensi master lain). Skrip DB: `105_rename_master-data_to_master.sql`.
Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler `master-metode.ts` (port metode & dokumen_metode dari monolit dengan `MD_TABLE`).
- Action `picklist_evaluasi_metode` untuk Select profil default di form metode.
- UI `master-metode.vue` memakai `EprocMasterPage` + child pane dokumen metode.
- Registrasi RBAC direncanakan di skrip `077_insert_master-data-split_modules.sql` (belum dieksekusi).

### Changed

- (kosongkan bila tidak ada)

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
