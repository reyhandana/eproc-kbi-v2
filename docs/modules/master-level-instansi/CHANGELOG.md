# Changelog: master-level-instansi

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-29 — Tanpa konteks jabatan aktif

### Changed

- UI: `require-work-context=false` pada `EprocMasterPage`.
- Backend: katalog `instansi_level` global (`instansi_id` NULL); audit memakai `getActorConfigTenantId`, tanpa `user_jabatan_list`.

## 2026-10-23 — layout list seperti stage-pengumuman

### Changed

- Halaman daftar memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu filter, `DataTable` native, aksi ikon + kebab, pager bernomor) lewat `EprocMasterPage`.

## 2026-09-10 — UI EprocMasterPage

### Changed

- Layout diselaraskan dengan master KBLI (`EprocMasterPage`); tombol toolbar `size="small"`.

## 2026-09-10 — Unreleased / v0.1

### Added

- Modul CRUD katalog level instansi (port eoffice `MasterLevelInstansi`).
- Kolom `instansi_level_keterangan` — `docs/database/script/097_alter_instansi_level_keterangan.sql`.
- Registrasi RBAC `docs/database/script/098_insert_master-level-instansi_module.sql`.

### Changed

- Menu dipindah ke folder **Master Data**.

### Fixed

- (kosong)

### Removed

- (kosong)
