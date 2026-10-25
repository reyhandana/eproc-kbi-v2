# Changelog: master-jenis-kontrak

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-23 — layout list seperti stage-pengumuman

### Changed

- Halaman daftar memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu filter, `DataTable` native, aksi ikon + kebab, pager bernomor) lewat `EprocMasterPage`.

## 2026-09-10

### Added

- Modul awal: SPEC, handler `master-jenis-kontrak.ts`, UI `EprocMasterPage`.
- Tabel `md_jenis_kontrak` + seed 5 jenis (skrip `109`).
- Registrasi RBAC `developer` / `admin-master-data` / `admin-sistem` (skrip `110`).
- Flag sistem `is_boq`, `is_milestone`, `is_kpi`, `is_po_turunan` sebagai SMALLINT 0/1.
