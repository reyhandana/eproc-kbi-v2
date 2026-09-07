# Changelog: master-data-jenis-pengadaan

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler `master-data-jenis-pengadaan.ts` (port dari monolit dengan `MD_TABLE`).
- Action `picklist_evaluasi_metode` untuk Select profil default di form jenis.
- UI `master-data-jenis-pengadaan.vue` memakai `EprocMasterPage`.
- Registrasi RBAC direncanakan di skrip `077_insert_master-data-split_modules.sql` (belum dieksekusi).
