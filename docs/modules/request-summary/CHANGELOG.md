# Changelog: request-summary

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — scope se-instansi

### Fixed
- `summary_list` tidak lagi memakai scope jabatan/unit pribadi; item dari semua PR `disetujui` se-`instansi_id` penempatan actor.

## 2026-10-22 — tombol Detail PR

### Added
- Kolom **Aksi** dengan tombol mata untuk membuka detail PR di `request-view`.

## 2026-10-21 — v0.1.4

### Fixed

- Scroll horizontal/vertikal tabel sheet: scroll di dalam `p-datatable-table-container` (pola AppTable sipuka), kartu dikunci ke lebar viewport agar scrollbar X selalu muncul.

## 2026-10-21 — v0.1.3

### Changed

- Daftar & ringkasan hanya menampilkan item dari PR berstatus **disetujui**; filter status di UI dihapus.

## 2026-10-21 — v0.1.2

### Changed

- Menu section: **Pre Procurement** (skrip `208`; sebelumnya di Procurement).

## 2026-10-21 — v0.1.1

### Changed

- Urutan menu: **Summary Kebutuhan** di bawah **Request Masuk** (`sort_order` 12).

## 2026-10-21 — v0.1

### Added

- Modul **Summary Kebutuhan** (`request-summary`): tabel baris item kebutuhan (lumpsum & rincian) + kolom PR.
- Aksi `summary_list` (filter tahun/unit/status/jenis kontrak, summary kartu, urut server).
- Registrasi RBAC: `developer`, `tim-pengadaan`; baca `approver`, `executive`.
- SPEC + skrip `207_insert_request-summary_module.sql`.
