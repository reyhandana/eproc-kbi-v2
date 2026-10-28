# Changelog — dashboard-permintaan

## [2026-10-28]

### Fixed

- Query live PR tidak lagi memakai `request.tenant_id` (kolom sudah di-drop skrip 386). Scope tenant lewat `organisasi.tenant_id`.

### Changed

- Grant RBAC grup `approver` dicabut — skrip `397_approver_revoke_dashboard-permintaan_rbac.sql` (`first_load_module` approver dari `dashboard-permintaan` → `request-approval` bila masih terpasang).
- Grant RBAC grup `unit-pemohon` dicabut — skrip `391_unit_pemohon_dashboard_rbac.sql` (beranda unit pemohon → modul `dashboard`).

## [2026-10-27]

### Changed

- Layout diselaraskan dengan `dashboard-vendor` / `dashboard-eksekutif` / `dashboard-procurement`: breadcrumb, judul uppercase, mode lamp REAL-TIME/DATA DEMO tanpa background, filter dialog, section title. Padding kiri-kanan scroll mengikuti `--fw-content-padding`.
- Filter inline diganti dialog `AppModalDialog` (tahun, organisasi, metode, status, tanggal, pencarian) dengan Reset / Batal / Terapkan.
- Grid chart memakai pola 6 kolom (`dpm-chart-half` span 3) agar baris penuh tanpa celah kosong.

## [2026-10-25]

### Added

- Dashboard Purchase Request baca-saja dengan kartu status, total nilai, dan facet metode.
- Lingkup organisasi untuk `unit-pemohon`, termasuk empty state aman bila jabatan organisasi belum tersedia.
- Chart ApexCharts untuk metode, status, tren dua belas bulan, dan organisasi.
- Highlight, insight, serta tabel monitoring server-side yang membuka `request-view`.
- Sumber live/dummy dengan guard production dan helper murni beserta tes.
- Registrasi modul dan RBAC melalui skrip SQL 314 tanpa eksekusi database.
