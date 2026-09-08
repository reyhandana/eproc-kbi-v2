# Changelog: master-data-profil-evaluasi

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-08 — Unreleased / v0.2

### Changed

- Layout Card + AppTable + Tabs (Profil / Katalog formula / Tipe ronde), selaras `master-data-metode`.

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler `master-data-profil-evaluasi.ts` (port evaluasi_* / bidding_tipe_ronde dari monolit dengan `MD_TABLE`).
- Validasi komponen berbobot via `eprocMdHelpers` (total skor 100, harga_otomatis, lock transaksi).
- Action `evaluasi_metode_set_default` — update `md_metode` / `md_jenis_pengadaan` via Knex.
- Action `picklist_metode` dan `picklist_jenis_pengadaan` agar Vue tidak memanggil modul metode/jenis.
- UI `master-data-profil-evaluasi.vue` + `ProfilEvaluasiView.vue` (port `ProfilEvaluasiPane`).
- Registrasi RBAC direncanakan di skrip `077_insert_master-data-split_modules.sql` (belum dieksekusi).

### Changed

- (kosongkan bila tidak ada)

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
