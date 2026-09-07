# Changelog: eproc-bidding

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 11 Task 1

### Added

- `SPEC.md` — flow e-Bidding multi-ronde (tiga ilustrasi konfigurasi), validasi submit, own-data vendor, matriks action/RBAC; lelang Fase 3 (DDL + stub actions); batas vs evaluasi/tender/paket.
- Skrip `docs/database/script/047_create_bidding_tables.sql` — DDL `bidding_ronde`, `bidding_ronde_peserta`, `bidding_submission`, `bidding_submission_dokumen`, `lelang`, `lelang_bid` (FK ke `bidding_tipe_ronde` yang sudah ada di 030 — tidak di-CREATE ulang).
- Skrip `docs/database/script/048_insert_eproc-bidding_module.sql` — registrasi modul + action MVP + stub lelang Fase 3 + RBAC `developer` / `tim-pengadaan` / `vendor` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
