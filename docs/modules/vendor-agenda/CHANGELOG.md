# Changelog: vendor-agenda

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — tenant portal penyedia

### Changed
- Kalender memakai tautan `vendor_user` (`requireVendorActor`), bukan meta sesi JWT.

## 2026-10-27 — Unreleased / v0.1

### Added

- Modul awal `vendor-agenda`: kalender FullCalendar baca-saja untuk penyedia (tahap + kegiatan agenda paket undangan, own-data via `tender_undangan`).
- Registrasi RBAC + menu (`369_insert_vendor-agenda_module.sql`; `016;Portal Vendor`, sort 20, setelah skrip 365). Action `data_list` untuk `developer` dan `vendor`.
- SPEC + CHANGELOG modul.

### Changed

- Layout halaman ke chrome standar `eproc-master-page` + `pl-*` (judul strip, breadcrumb, filter, kartu kalender).

### Fixed

- Import `@fullcalendar/core/vdom` sebelum plugin agar modul tidak gagal load di Vite (error FullCalendarVDom → placeholder “Modul belum tersedia”).
- Padding halaman: `.eproc-master-page` dikecualikan dari chrome `*-page` agar tidak dobel dengan `.pl-page`.

### Removed

- (kosongkan bila tidak ada)
