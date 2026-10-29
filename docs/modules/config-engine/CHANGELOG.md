# Changelog: config-engine

## 2026-10-30

### Added

- Ambang kelengkapan terverifikasi (`vendor_activation_min_percent`, default 90) di bagian Vendor.

## 2026-10-29

### Changed
- Scope `tenant_config` lewat `resolveActorInstansiId` (`user_instansi`); action `user_jabatan.list` dihapus; UI tanpa picker jabatan.

## 2026-09-08

### Changed
- Layout chrome `EprocDomainCard` (form; tanpa tabel), selaras `master-metode`.

## 2026-09-07

### Added
- Flag `inventory_enabled`, `customer_enabled`, `tte_enabled`, `blast_vendor_enabled` di form Modul tambahan.

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 06 (plan_binding UI)

### Added

- Select **Mode ikatan pagu** (`plan_binding`: strict|loose|multiple) di grup Rencana; disimpan lewat `extensions` pada `config_update`.

### Changed

- `SPEC.md` — dokumentasi ekstensi `plan_binding` + UI.

## 2026-09-04 — Plan 04 Task 1

### Added

- SPEC modul `config-engine` (flow onboarding, kontrak JSON/`EprocFlags`, RBAC).
- DDL `docs/database/script/032_create_tenant_config.sql` — tabel `tenant_config`.
- Registrasi RBAC `docs/database/script/033_insert_config-engine_module.sql` — group `developer` + `admin-sistem`; action `data_list`, `config_get`, `config_update`.
- Handler + UI `apps/mod/config-engine/` — form grouped Rencana / Usulan / Vendor / Kontrak / Evaluasi.
- Wiring `loadFlags` di `apps/mod/_shared/eprocFlags.ts` + tes Plan 04 (baris ada / hilang / JSON invalid / enum valid).

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
