# Changelog: eproc-rencana

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 06 Task 1

### Added

- `SPEC.md` — flow per `rencana_tipe`, gate `plan_type=none`, submit RUP vs non-RUP, `plan_binding`, matriks action/RBAC.
- Skrip `docs/database/script/036_create_rencana_tables.sql` — DDL `rencana` + `rencana_item`.
- Skrip `docs/database/script/037_insert_eproc-rencana_module.sql` — registrasi modul + RBAC `developer` / `unit-pemohon` / `approver`.
- Handler `apps/mod/eproc-rencana/eproc-rencana.ts` + `helpers.ts` + tes unit gate/import.
- UI `eproc-rencana.vue` + CSS — list filter tahun/unit, detail item pagu/saldo, Message bila nonaktif.
- Config-engine: Select `plan_binding` di grup Rencana (ekstensi JSON).

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
