# Changelog: paket-agenda

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — drop `tenant_id`

### Changed
- Kegiatan manual dan filter kalender mengikuti header `paket.instansi_id` (bukan `paket_agenda.tenant_id`).

## 2026-10-27 — Unreleased / v0.1

### Added

- Modul awal `paket-agenda`: kalender FullCalendar (bulan/minggu/hari/daftar) gabungan tahap `paket_tahap` + kegiatan manual.
- Tabel `paket_agenda` (`367_create_paket_agenda.sql`) dan registrasi RBAC + menu (`368_insert_paket-agenda_module.sql`; `011;Procurement`, sort 23).
- Action `data_list`, `agenda_get`, `agenda_insert`, `agenda_update`, `agenda_delete`, `paket_picklist`.
- Helper `eprocPaketAgendaHelpers.ts` beserta tes.
- SPEC + CHANGELOG modul.

### Changed

- Layout halaman ke chrome standar `eproc-master-page` + `pl-*` (judul strip, breadcrumb, filter, kartu kalender).

### Fixed

- Import `@fullcalendar/core/vdom` sebelum plugin agar modul tidak gagal load di Vite (error FullCalendarVDom → placeholder “Modul belum tersedia”).
- Padding halaman: `.eproc-master-page` dikecualikan dari chrome `*-page` agar tidak dobel dengan `.pl-page`.

### Removed

- (kosongkan bila tidak ada)
