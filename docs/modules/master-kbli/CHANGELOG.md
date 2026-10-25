# Changelog: master-kbli

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-23 — layout list seperti stage-pengumuman

### Changed

- Halaman daftar memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu filter, `DataTable` native, aksi ikon + kebab, pager bernomor) lewat `EprocMasterPage`.

## 2026-09-10 — Filter Tahun picklist

### Changed

- Filter toolbar **Tahun** memakai picklist dari tahun yang sudah ada di data (`data_list` → `tahun`), bukan input angka bebas.

## 2026-09-10 — Rename module_id

### Changed

- module_id / folder diganti dari `master-data-*` menjadi `master-*` (selaras konvensi master lain). Skrip DB: `105_rename_master-data_to_master.sql`.

## 2026-09-10 — Unreleased / v0.2

### Added

- Kolom `kbli_tahun` (versioning edisi). Unique `(tenant_id, kbli_tahun, kbli_kode)`.
- Skrip `101_alter_md_kbli_tahun.sql` dan seed `102_seed_md_kbli_2023.sql` (katalog KBLI 2020 sebagai tahun aplikasi 2023: 2290 baris).
- UI: kolom/filter/field Tahun; picklist induk terfilter tahun yang sama.

### Changed

- Insert/update mewajibkan tahun; induk harus edisi tahun yang sama.
- `kbli_list` mendukung filter `kbli_tahun` dan mode `picklist` (tanpa cap 200).

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler `master-kbli.ts` (port dari monolit dengan `MD_TABLE`, validasi `SELF_PARENT`).
- UI `master-kbli.vue` memakai `EprocMasterPage`; picklist induk via `kbli_list` modul yang sama.
- Registrasi RBAC direncanakan di skrip `077_insert_master-data-split_modules.sql` (belum dieksekusi).
