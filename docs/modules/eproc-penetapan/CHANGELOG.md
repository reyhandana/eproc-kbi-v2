# Changelog: eproc-penetapan

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 13 Task 1

### Added

- `SPEC.md` — flow rekomendasi → (approval opsional) → ditetapkan → assign PIC; aturan wajib `evaluasi_hasil`; UNIQUE `paket_id` (MVP); PIC UNIQUE `(paket_id, user_id)` + satu aktif per paket (runtime Task 2); batas vs evaluasi, paket, kontrak.
- Skrip `docs/database/script/051_create_penetapan_tables.sql` — DDL `penetapan`, `pic` (FK ke `paket` / `vendor` / `fw_users`).
- Skrip `docs/database/script/052_insert_eproc-penetapan_module.sql` — registrasi modul + action MVP + stub approve/reject Fase 2 + RBAC `developer` / `tim-pengadaan` / `approver` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
