# Changelog: master-tahap

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-10 — list tanpa kategori/modul

### Changed

- Kolom daftar **Kategori** dan **Modul terkait** disembunyikan.
- Form tahap juga tanpa field kategori & modul terkait (kategori default `Konfigurabel` saat insert; tautan modul tidak diubah dari UI).

## 2026-09-10 — default_day (SLA)

### Added

- Kolom `default_day` pada `md_tahap`: patokan lama pelaksanaan tahap (hari) untuk acuan SLA.
- Skrip `107_alter_md_tahap_default_day.sql`.
- UI: kolom **Default hari** + field form **Default hari (SLA)**.

## 2026-09-10 — Rename module_id

### Changed

- module_id / folder diganti dari `master-data-*` menjadi `master-*` (selaras konvensi master lain). Skrip DB: `105_rename_master-data_to_master.sql`.

## 2026-09-08 — Unreleased / v0.2

### Added

- Relasi N:N tahap–modul (`md_tahap_module`) + picklist `fw_modules` di form tahap (MultiSelect).
- Skrip `078_create_md_tahap_module.sql` (DDL + RBAC `picklist_fw_modules`).

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler `master-tahap.ts` (port tahap & kriteria_evaluasi dari monolit dengan `MD_TABLE`).
- Tahap katalog global (`getGlobalRow`); kriteria evaluasi scoped tenant.
- UI `master-tahap.vue` memakai `EprocMasterPage` + child pane kriteria evaluasi.
- Registrasi RBAC direncanakan di skrip `077_insert_master-data-split_modules.sql` (belum dieksekusi).
