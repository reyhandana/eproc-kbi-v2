# Changelog: request-monitoring

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28

### Fixed

- `monitor_list` tidak lagi memakai scope jabatan/unit pribadi (`applyWorkVisibility`); daftar memuat semua PR berjalan (`dikirim` / `pending` / `disetujui`) pada unit dengan `organisasi.instansi_id` sama dengan penempatan actor.

## 2026-10-25

### Added

- Modul daftar baca-saja Monitoring PR di section Requisition untuk tim pengadaan.
- Daftar hanya Purchase Request berstatus dikirim, proses persetujuan, atau disetujui.
- Filter tahun, unit pengusul, status, dan kata kunci; klik baris membuka profil `request-view`.
- Registrasi RBAC `docs/database/script/323_insert_request-monitoring_module.sql`.
