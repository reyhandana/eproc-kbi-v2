# Changelog: contract-bast

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-24 — v0.1

### Added

- Modul awal: SPEC, handler `contract-bast`, UI daftar/detail, service `eprocBastService` + aturan murni `eprocBastHelpers`.
- Aksi `data_list`, `bast_list`, `bast_get`, `bast_submit`, `bast_approve`, `bast_reject`.
- Stub `handover_submit`, `handover_inspect`, `finding_upsert` (pesan belum tersedia).
- Skrip registrasi `docs/database/script/279_insert_contract-bast_module.sql` (belum dieksekusi pada tugas ini): RBAC `developer`, `tim-pengadaan`, `pemeriksa-bast`, `vendor`, serta baca untuk `pengawas-teknis` / `contract-owner` / `executive`; cabut aksi BAST dari `kontrak`; tautan tahap `bast` ke modul ini.

### Changed

- (tidak ada)

### Fixed

- (tidak ada)

### Removed

- (tidak ada)
