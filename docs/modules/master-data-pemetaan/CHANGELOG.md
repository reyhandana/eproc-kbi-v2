# Changelog: master-data-pemetaan

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-08 — Unreleased / v0.2

### Changed

- Layout master–detail 2 kolom: kiri daftar metode, kanan tahap metode terpilih (pola Card `master-data-metode`).
- Picklist metode menyertakan `tahap_count` dan pencarian kode/nama.

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler `master-data-pemetaan.ts` (port `metodeTahap*` dari monolit dengan `MD_TABLE`).
- Action `picklist_metode` dan `picklist_tahap` agar Vue tidak memanggil modul metode/tahap.
- UI `master-data-pemetaan.vue` + `PemetaanView.vue` (port `PemetaanPane`, filter metode + tabel pemetaan).
- Registrasi RBAC direncanakan di skrip `077_insert_master-data-split_modules.sql` (belum dieksekusi).

### Changed

- (kosongkan bila tidak ada)

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
