# Changelog: dashboard-eksekutif

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — query PR tanpa request.tenant_id

### Fixed

- Agregat RUP/PR live tidak lagi memakai `request.tenant_id` (kolom sudah di-drop skrip 386). RUP "sudah pengadaan" merujuk `request.plan_item_id`; kartu PR dan tren PR di-scope lewat `organisasi.tenant_id`.

## 2026-10-26 — layout selaras dashboard-vendor

### Changed

- Header: breadcrumb, judul uppercase, mode lamp REAL-TIME/DATA DEMO, tombol Filter (dialog), refresh ikon-saja — pola sama `dashboard-vendor`.
- Filter inline diganti dialog `AppModalDialog` (tahun, tanggal, organisasi, metode, jenis, sumber anggaran) dengan Reset / Batal / Terapkan.
- Section title memakai `de-section-head` (judul + garis + subteks) untuk Portofolio, Analisis & tren, Fokus operasional, Agenda — tanpa section title langsung di bawah header.
- Padding kiri-kanan `de-scroll` mengikuti `--fw-content-padding`, supaya isi tidak terpotong saat padding modul di konfigurasi bukan 1rem.

## 2026-10-25 — v0.1

### Added

- Modul awal dashboard eksekutif: `SPEC.md` (persona pimpinan, read-only, RUP/PR terpisah, action `data_list`, `stats_summary`, `list_aktif`, `list_belum_kontrak`; aktor `developer`, `executive`, `admin-sistem`, `tim-pengadaan`).

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
