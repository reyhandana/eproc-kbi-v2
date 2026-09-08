# Changelog: master-data-tahap

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-08 — Unreleased / v0.2

### Added

- Relasi N:N tahap–modul (`md_tahap_module`) + picklist `fw_modules` di form tahap (MultiSelect).
- Skrip `078_create_md_tahap_module.sql` (DDL + RBAC `picklist_fw_modules`).

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler `master-data-tahap.ts` (port tahap & kriteria_evaluasi dari monolit dengan `MD_TABLE`).
- Tahap katalog global (`getGlobalRow`); kriteria evaluasi scoped tenant.
- UI `master-data-tahap.vue` memakai `EprocMasterPage` + child pane kriteria evaluasi.
- Registrasi RBAC direncanakan di skrip `077_insert_master-data-split_modules.sql` (belum dieksekusi).

### Changed

- (kosongkan bila tidak ada)

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
