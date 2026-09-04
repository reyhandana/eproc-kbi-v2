# Changelog: eproc-master-data

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-04 — Plan 03 Task 2

### Added

- Handler Node `apps/mod/eproc-master-data/eproc-master-data.ts` — seluruh action 031, `listResponse` paginasi, RBAC per cabang, validasi bobot skor = 100 dan `harga_otomatis` bukan pass/fail, `evaluasi_metode_set_default`, audit mutasi.
- UI Vue tab Metode / Tahap / Pemetaan / Jenis / KBLI / Profil Evaluasi (pola shell `dev-ref-customer`); kriteria & dokumen sebagai sub-dialog; katalog formula dan tipe ronde baca-saja.
- `helpers.ts` — unwrap list, validasi komponen, pesan domain.

### Changed

- SPEC: UI/handler Task 2 dihapus dari “bukan tanggung jawab” (sudah diimplementasikan).

### Fixed

- (kosong)

### Removed

- (kosong)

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
