# Changelog: master-level

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-29 — Tanpa konteks jabatan aktif

### Changed

- UI: `require-work-context=false` pada `EprocMasterPage`.
- Backend: tenant lewat `getActorConfigTenantId` (`user_instansi`); jenjang di-scope join `instansi.tenant_id`, bukan jabatan/`instansi_id` actor.
- Picklist level instansi: katalog global (`instansi_level.instansi_id` NULL).

## 2026-10-23 — layout list seperti stage-pengumuman

### Changed

- Halaman daftar memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu filter, `DataTable` native, aksi ikon + kebab, pager bernomor) lewat `EprocMasterPage`.

## 2026-09-10 — UI EprocMasterPage

### Changed

- Layout diselaraskan dengan master KBLI (`EprocMasterPage`): Card, toolbar `size="small"`, filter level instansi + Cari kiri, refresh/Tambah kanan.

## 2026-09-10 — Unreleased / v0.1

### Added

- Modul CRUD jenjang unit per level instansi (port eoffice `MasterLevelStruktur`).
- Filter toolbar: pilih level instansi dulu, lalu kelola Direksi / Direktorat / Bagian / Subbagian.
- Registrasi RBAC `docs/database/script/099_insert_master-level_module.sql`.

### Changed

- Menu dipindah ke folder **Master Data**.

### Fixed

- (kosong)

### Removed

- (kosong)
