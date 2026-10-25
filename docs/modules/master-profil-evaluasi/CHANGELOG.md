# Changelog: master-profil-evaluasi

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-25 — layout list seperti stage-pengumuman

### Changed

- Halaman daftar memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu filter, `DataTable` native, aksi ikon + kebab, pager bernomor). Tab Profil / Katalog formula / Tipe ronde tetap.

## 2026-09-10 — Rename module_id

### Changed

- module_id / folder diganti dari `master-data-*` menjadi `master-*` (selaras konvensi master lain). Skrip DB: `105_rename_master-data_to_master.sql`.
Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-08 — Unreleased / v0.2

### Changed

- Layout Card + AppTable + Tabs (Profil / Katalog formula / Tipe ronde), selaras `master-metode`.

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler `master-profil-evaluasi.ts` (port evaluasi_* / bidding_tipe_ronde dari monolit dengan `MD_TABLE`).
- Validasi komponen berbobot via `eprocMdHelpers` (total skor 100, harga_otomatis, lock transaksi).
- Action `evaluasi_metode_set_default` — update `md_metode` / `md_jenis_pengadaan` via Knex.
- Action `picklist_metode` dan `picklist_jenis_pengadaan` agar Vue tidak memanggil modul metode/jenis.
- UI `master-profil-evaluasi.vue` + `ProfilEvaluasiView.vue` (port `ProfilEvaluasiPane`).
- Registrasi RBAC direncanakan di skrip `077_insert_master-data-split_modules.sql` (belum dieksekusi).

### Changed

- (kosongkan bila tidak ada)

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
