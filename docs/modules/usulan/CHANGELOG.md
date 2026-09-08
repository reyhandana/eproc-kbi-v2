# Changelog: usulan

## 2026-09-08

### Added

- Chrome list/detail `EprocDomainCard` + `AppTable` (toolbar `AppTableSearchBar`, paginator di `#footer`).
- Buka form/detail lewat modul anak `usulan-edit` (wizard modal) dan `usulan-view` (profil tab).

### Changed

- UI daftar saja: form dialog dan detail in-page dipindah ke `usulan-edit` / `usulan-view`.
- Handler list menjadi wrapper `_shared/eprocUsulanService` (mutasi API lama tetap ada).
- Helper domain dipindah ke `_shared/eprocUsulanHelpers.ts`.

### Removed

- Form modal dan mode detail di `usulan.vue`.

## 2026-09-07

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 08 Task 2

### Added

- Handler `apps/mod/usulan/usulan.ts` — CRUD, submit + `startApproval`, sync status approval, reserve/release saldo, tim otomatis, dokumen/vendor, picklist lokal.
- Helper + tes `helpers.ts` / `helpers.test.ts` — gate `request_form`, justifikasi penunjukan, `plan_binding`, reserve/release.
- UI `usulan.vue` + `usulan.css` — shell list/detail, form, lampiran, tim, undangan vendor (tanpa `module('vendor')`).
- Action picklist di `041_insert_usulan_module.sql` (idempotent): `usulan_metode_picklist`, `usulan_vendor_picklist`, `usulan_rencana_item_picklist`.
- Kolom `usulan_saldo_reserved` di `040_create_usulan_tables.sql` (idempotent ALTER).

### Changed

- `SPEC.md` — dokumentasi reserve/release/commit saldo, MVP `plan_binding=multiple`, daftar action picklist, status Implemented Task 2.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-07 — Plan 08 Task 1

### Added

- `SPEC.md` — flow FSD-3, status draft→…→disetujui/ditolak/dikembalikan, aturan `plan_binding` (strict/loose/multiple), heuristik justifikasi penunjukan, matriks action/RBAC.
- Skrip `docs/database/script/040_create_usulan_tables.sql` — DDL `usulan`, `usulan_detail`, `usulan_dokumen`, `usulan_tim`, `usulan_vendor`.
- Skrip `docs/database/script/041_insert_usulan_module.sql` — registrasi modul + RBAC `developer` / `unit-pemohon` / `approver` / `keu` / `kepatuhan` / `tim-pengadaan`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
