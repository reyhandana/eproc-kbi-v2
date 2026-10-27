# Changelog: contract-dashboard

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-27 — layout selaras section Dashboard

### Changed

- Header: breadcrumb, judul uppercase, mode lamp REAL-TIME/DATA DEMO tanpa background, filter dialog, refresh ikon-saja — pola sama modul Dashboard lain.
- Section title untuk Progres & pembayaran, Status & kinerja, Analisis & tren, Daftar tindak lanjut.
- Padding kiri-kanan `cdd-scroll` mengikuti `--fw-content-padding`.
- Nilai uang KPI / portofolio / pembayaran / sumbu chart memakai `formatRupiahCompact` (satuan **Juta** / **Milyar** / **Triliun**); tooltip chart tetap `formatRupiah` penuh.

## 2026-10-25 — v0.2

### Changed

- Memperkaya `stats_summary` dengan portofolio tahunan, tren nilai 12 bulan, komposisi pola, jatuh tempo, kontrak terbaru, dan lima penyedia aktif teratas.
- Menambahkan filter tahun serta filter status, pola, dan pencarian khusus daftar kontrak terbaru.
- Menambahkan widget ApexCharts tanpa menghapus KPI, progres, pembayaran, BAST, garansi, status, perhatian, dan kinerja penyedia yang sudah ada.
- Gelombang 2 bersifat code-only: tidak menambah action, grant, metadata menu, atau skrip SQL.

## 2026-10-24 — v0.1

### Added

- Modul baca-saja KPI portofolio kontrak (requirement §14): aktif, terlambat, jatuh tempo, progres vs rencana, outstanding, BAST menunggu, klaim garansi, dan ringkasan nilai penyedia.
- Registrasi RBAC `docs/database/script/290_insert_contract-dashboard_module.sql` untuk `developer`, `executive`, `tim-pengadaan`, dan `contract-owner` (belum dieksekusi).
- Deep-link kartu ke modul sibling dan baris perhatian ke detail `contract`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
