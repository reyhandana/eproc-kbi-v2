# Changelog: paket-kalender

## 2026-10-28 — drop `tenant_id`

### Changed
- Filter kalender tahap paket memakai `paket.instansi_id` (bukan `paket.tenant_id`).

## 2026-10-25

### Added

- Modul Kalender Pengadaan: Gantt tahunan, kolom minggu, satu garis warna per tahap untuk paket yang diumumkan atau sedang berjalan.

### Changed

- Setiap baris paket menampilkan dua jalur batang: **Target** (rencana) dan **Realisasi** (aktual), tampilan batang sama; legenda hanya warna tahap + hari ini.
- Tahap belum mulai (`pending`) tidak lagi dipudar — tampilan solid seperti tahap berjalan/selesai.

### Fixed

- (tidak ada)

### Removed

- (tidak ada)
