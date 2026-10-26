# Changelog: dashboard-harga

## [Unreleased]

## 2026-10-27 — layout selaras dashboard-vendor

### Changed

- Header: breadcrumb dari `fw_modules`, judul uppercase, mode lamp REAL-TIME/DATA DEMO (tanpa latar), `SelectButton` sumber, tombol Filter (dialog), refresh ikon-saja — pola sama `dashboard-eksekutif` / `dashboard-procurement`.
- Filter inline diganti dialog `AppModalDialog` (tahun, wilayah, jenis, semua item) dengan Reset / Batal / Terapkan.
- Section title memakai `dh-section-head` untuk Matriks & perbandingan dan Kualitas data — tanpa section title langsung di bawah header. Padding kiri-kanan scroll mengikuti `--fw-content-padding`.

## [2026-10-25]

### Added

- Dashboard analitik harga penawaran per wilayah dengan sumber live/dummy.
- KPI cakupan, matriks maksimal 12 item, perbandingan wilayah, dan detail penawaran.
- Median harga, acuan kontrak, serta panel kualitas data maksimal 50 masalah.
- Guard tabel/kolom agar instalasi parsial menghasilkan empty state yang aman.
- Registrasi menu dan RBAC baca melalui skrip 318 yang belum dieksekusi.
