# Changelog: eproc-kontrak

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 14 Task 1

### Added

- `SPEC.md` — tiga pola penutupan; MVP pola B `po_spk_agreement_bast` (PO/SPK → Agreement → BAST); pola A/C + Kick Off + TTE Fase 2; gate `kontrak_insert` dari `penetapan` `ditetapkan`; dualitas tulis tabel closure dengan Stage `eproc-paket`; batas vs kinerja vendor (plan 05).
- Skrip `docs/database/script/053_create_kontrak_tables.sql` — DDL `kontrak`, `kontrak_versi`, `kontrak_legal`, `po_spk`, `agreement`, `bast`, `kick_off` (FK ke `paket` / `vendor` / `fw_users`; UNIQUE `paket_id` / ToP JSONB).
- Skrip `docs/database/script/054_insert_eproc-kontrak_module.sql` — registrasi modul + action MVP + stub Fase 2 + RBAC `developer` / `tim-pengadaan` / `legal` / `pemeriksa-bast` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
