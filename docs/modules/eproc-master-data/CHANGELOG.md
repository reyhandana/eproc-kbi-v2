# Changelog: eproc-master-data

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-04 — Plan 03 Task 1

### Added

- `SPEC.md` — flow admin kelola master, kepemilikan tabel (termasuk `evaluasi_formula` / `evaluasi_metode` / `bidding_tipe_ronde`), aturan simpan bobot 100 + `harga_otomatis`, batas vs vendor/paket/evaluasi/bidding.
- Skrip `docs/database/script/030_create_eproc_master_tables.sql` — DDL 11 tabel + seed formula, tipe ronde, dan tahap FSD-4.2.
- Skrip `docs/database/script/031_insert_eproc-master-data_module.sql` — registrasi `fw_modules` / `fw_actions` + assign `developer`, `admin-master-data`, `admin-sistem`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
