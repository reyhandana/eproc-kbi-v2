# Changelog: contract-closure

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-24 — v0.1

### Added

- Modul `contract-closure`: daftar (breadcrumb, filter, tabel) dan detail inline versi / PO/SPK / Agreement / Legal / Kick Off / TTE.
- Service `_shared/eprocContractClosureService` memakai kolom `contract_*`.
- Tampilan penyedia `kontrak_saya_list` / `kontrak_saya_get`.
- Registrasi RBAC `docs/database/script/291_insert_contract-closure_module.sql` (belum dieksekusi).

### Changed

- Tautan tahap `kontrak`, `po_spk`, `agreement`, `kick_off` di kode mengarah ke `contract-closure`. Tahap `bast` mengarah ke `contract-bast`.

### Fixed

- (tidak ada)

### Removed

- Aksi `bast_submit` / `bast_approve` / `bast_reject` tidak dipindahkan ke modul ini.
