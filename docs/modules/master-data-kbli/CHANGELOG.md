# Changelog: master-data-kbli

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler `master-data-kbli.ts` (port dari monolit dengan `MD_TABLE`, validasi `SELF_PARENT`).
- UI `master-data-kbli.vue` memakai `EprocMasterPage`; picklist induk via `kbli_list` modul yang sama.
- Registrasi RBAC direncanakan di skrip `077_insert_master-data-split_modules.sql` (belum dieksekusi).
