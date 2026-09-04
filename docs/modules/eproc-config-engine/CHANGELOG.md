# Changelog: eproc-config-engine

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-04 — Plan 04 Task 1

### Added

- SPEC modul `eproc-config-engine` (flow onboarding, kontrak JSON/`EprocFlags`, RBAC).
- DDL `docs/database/script/032_create_tenant_config.sql` — tabel `tenant_config`.
- Registrasi RBAC `docs/database/script/033_insert_eproc-config-engine_module.sql` — group `developer` + `admin-sistem`; action `data_list`, `config_get`, `config_update`.
- Handler + UI `apps/mod/eproc-config-engine/` — form grouped Rencana / Usulan / Vendor / Kontrak / Evaluasi.
- Wiring `loadFlags` di `apps/mod/_shared/eprocFlags.ts` + tes Plan 04 (baris ada / hilang / JSON invalid / enum valid).

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
