# Changelog: eproc-usulan

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 08 Task 1

### Added

- `SPEC.md` — flow FSD-3, status draft→…→disetujui/ditolak/dikembalikan, aturan `plan_binding` (strict/loose/multiple), heuristik justifikasi penunjukan, matriks action/RBAC.
- Skrip `docs/database/script/040_create_usulan_tables.sql` — DDL `usulan`, `usulan_detail`, `usulan_dokumen`, `usulan_tim`, `usulan_vendor`.
- Skrip `docs/database/script/041_insert_eproc-usulan_module.sql` — registrasi modul + RBAC `developer` / `unit-pemohon` / `approver` / `keu` / `kepatuhan` / `tim-pengadaan`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
