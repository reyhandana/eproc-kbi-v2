# Changelog: master-data

## 2026-09-08 — Split modul master-data

### Removed

- Folder kode `apps/mod/master-data/` (handler, Vue, helpers, komponen tab monolit).
- Modul `master-data` diganti enam modul terisolasi; tabel domain → prefiks `md_*` (skrip SQL terpisah, belum dieksekusi di lingkungan ini).
- CSS shell dipindah ke `apps/mod/_shared/eprocMasterData.css` (dipakai modul pemetaan & profil evaluasi).

### Changed

- SPEC ini ditandai **Obsolete**; SSOT aktif ada di `docs/modules/master-data-*/SPEC.md`.

## 2026-09-07

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-04 — Plan 03 Task 2 (fix round)

### Added

- (kosong)

### Changed

- SPEC: default profil juga ditegakkan di insert/update metode/jenis; FK tenant vs tahap global; bobot 0–100 + transaksi komponen.

### Fixed

- Profil `nonaktif` tidak bisa jadi default lewat simpan metode/jenis (bukan hanya `set_default`); Select UI menyembunyikan opsi nonaktif.
- FK tenant-scoped dicek `getTenantRow` sebelum tulis (metode/jenis `evaluasi_metode_id`; pemetaan `metode_id` pada update); tahap tetap katalog global.
- CHECK Postgres `23514` → `ERR_VALIDATE_422`; validasi bobot 0–100 di helper; `InputNumber` min/max pada `kriteria_bobot`.
- Mutasi komponen (insert/update/delete) atomik: `knex.transaction` + `FOR UPDATE` pada profil dan komponen.

### Removed

- (kosong)

## 2026-09-04 — Plan 03 Task 2

### Added

- Handler Node `apps/mod/master-data/master-data.ts` — seluruh action 031, `listResponse` paginasi, RBAC per cabang, validasi bobot skor = 100 dan `harga_otomatis` bukan pass/fail, `evaluasi_metode_set_default`, audit mutasi.
- UI Vue tab Metode / Tahap / Pemetaan / Jenis / KBLI / Profil Evaluasi (pola shell `dev-ref-customer`); kriteria & dokumen sebagai sub-dialog; katalog formula dan tipe ronde baca-saja.
- `helpers.ts` — unwrap list, validasi komponen, pesan domain.

### Changed

- SPEC: UI/handler Task 2 dihapus dari “bukan tanggung jawab” (sudah diimplementasikan).

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-04 — Plan 03 Task 1

### Added

- `SPEC.md` — flow admin kelola master, kepemilikan tabel (termasuk `evaluasi_formula` / `evaluasi_metode` / `bidding_tipe_ronde`), aturan simpan bobot 100 + `harga_otomatis`, batas vs vendor/paket/evaluasi/bidding.
- Skrip `docs/database/script/030_create_eproc_master_tables.sql` — DDL 11 tabel + seed formula, tipe ronde, dan tahap FSD-4.2.
- Skrip `docs/database/script/031_insert_master-data_module.sql` — registrasi `fw_modules` / `fw_actions` + assign `developer`, `admin-master-data`, `admin-sistem`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
