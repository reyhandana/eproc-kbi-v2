# Changelog — dashboard-permintaan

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
