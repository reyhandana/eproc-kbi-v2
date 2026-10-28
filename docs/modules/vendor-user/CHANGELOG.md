# Changelog: vendor-user

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28

### Fixed

- `data_delete`: lepas pasangan terakhir penyedia aktif tidak lagi ditolak (validasi `LAST_PIC` hanya relevan di `vendor-edit`); konfirmasi UI memperingatkan bila penyedia sementara tanpa akun terhubung.

## 2026-10-23 — v0.1

### Added

- Modul admin pairing user ↔ vendor: SPEC, registrasi RBAC (`271_insert_vendor-user_module.sql`), handler list/get/insert/update/delete + picklist, UI daftar + dialog tautkan/buat akun.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
