# Changelog: eproc-evaluasi

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 12 Task 1

### Added

- `SPEC.md` — flow evaluasi (skor manual, hitung snapshot, rumus `harga_otomatis` / `lowest_price` / `weighted_scoring`), negosiasi MVP + BA, stub MPV/FPPMKL/sanggah Fase 2; batas vs master 030, `eproc-paket` (`paket_ubah_evaluasi_metode`), bidding, penetapan.
- Skrip `docs/database/script/049_create_evaluasi_tables.sql` — DDL `evaluasi_skor`, `evaluasi_hasil`, `negosiasi`, `mpv`, `fppmkl`, `sanggah` (FK ke `evaluasi_metode_komponen` / `paket` / `vendor` yang sudah ada — **tidak** recreate master 030).
- Skrip `docs/database/script/050_insert_eproc-evaluasi_module.sql` — registrasi modul + action MVP + stub Fase 2 + RBAC `developer` / `tim-pengadaan` / `tim-pemeriksa` / `approver` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
