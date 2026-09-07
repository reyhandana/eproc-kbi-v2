# Changelog: eproc-tender

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 10 Task 1

### Added

- `SPEC.md` — flow undangan terbatas vs apply terbuka (+ filter KBLI), aanwijzing (jadwal, presensi, Q&A, BA), beauty contest pluggable, own-data vendor, matriks action/RBAC; perluasan `tender_undangan` + `paket_detail.paket_kbli`.
- Skrip `docs/database/script/045_create_tender_tables.sql` — DDL `tender_undangan`, `aanwijzing`, `aanwijzing_presensi`, `aanwijzing_tanya_jawab`, `beauty_contest`; ALTER `paket_detail.paket_kbli`.
- Skrip `docs/database/script/046_insert_eproc-tender_module.sql` — registrasi modul + action penuh Task 2 + RBAC `developer` / `tim-pengadaan` / `vendor` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
