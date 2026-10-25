# Changelog: master-organisasi

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-25 — layout split seperti stage-pengumuman

### Changed

- Halaman pohon unit + jabatan memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu split, `DataTable` native, aksi ikon + kebab). Dialog unit/jabatan/assign tetap `AppModalDialog`.

## 2026-09-10 — UI selaras master lain

### Changed

- Chrome Card tanpa subtitle; toolbar refresh + Unit baru `size="small"` di kanan.

## 2026-09-10 — Menu Master Data

### Changed

- Menu modul (unit + jabatan) dipindah ke folder **Master Data**.

## 2026-09-10 — Katalog jenjang terpisah

### Changed

- `organisasi_level` / `instansi_level` didokumentasikan sebagai milik `master-level` / `master-level-instansi`.

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul hub: pohon unit kerja (PrimeVue Tree), panel jabatan, dialog assign pejabat.
- Snapshot nama/kode pada `user_jabatan`; sinkron `user_instansi` setelah assign.
- Registrasi RBAC `docs/database/script/092_insert_master-organisasi_module.sql` (eksekusi manual).

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
