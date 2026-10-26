# Changelog: rbac-eproc

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-26 — Sync RBAC modul per grup bisnis

### Added

- Skrip `docs/database/script/351_sync_rbac_modules_per_business_group.sql` — replace matriks `fw_group_has_modules` + semua `fw_group_has_actions` untuk 9 grup bisnis (unit-pemohon, approver, tim-pengadaan, keu, kepatuhan, legal, penilai-vendor, vendor, executive); tidak menyentuh `developer` / `admin-sistem`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-04 — Plan 02 Task 1

### Added

- Skrip `docs/database/script/029_insert_eproc_groups.sql` — seed 12 `fw_groups` aktor bisnis eProcurement (idempoten).
- `SPEC.md` — matriks group → modul (Tech Spec §7, termasuk baris `developer`).
- Dokumentasi bahwa assign modul/action dilakukan di plan modul berikutnya.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
