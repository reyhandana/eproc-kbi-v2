# Changelog: rencana

## 2026-09-08

### Changed
- UI list/detail memakai `EprocDomainCard` + `AppTable` (pola master-data-metode); shell custom `er-shell` dihapus.

## 2026-09-07

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 06 Task 1

### Added

- `SPEC.md` — flow per `rencana_tipe`, gate `plan_type=none`, submit RUP vs non-RUP, `plan_binding`, matriks action/RBAC.
- Skrip `docs/database/script/036_create_rencana_tables.sql` — DDL `rencana` + `rencana_item`.
- Skrip `docs/database/script/037_insert_rencana_module.sql` — registrasi modul + RBAC `developer` / `unit-pemohon` / `approver`.
- Handler `apps/mod/rencana/rencana.ts` + `helpers.ts` + tes unit gate/import.
- UI `rencana.vue` + CSS — list filter tahun/unit, detail item pagu/saldo, Message bila nonaktif.
- Config-engine: Select `plan_binding` di grup Rencana (ekstensi JSON).

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
