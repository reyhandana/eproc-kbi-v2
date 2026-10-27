# Changelog: presentation

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-27

### Changed

- Header halaman hanya judul (chrome strip); tanpa ikon tile di samping judul.

### Removed

- Breadcrumb di header penjelasan sistem.

## 2026-10-25

### Added

- Halaman penjelasan sistem: ringkasan, diagram Vue Flow (alur utama dan enam bidang), katalog modul, aktor, dan modul per aktor.
- Registrasi `docs/database/script/326_insert_presentation_module.sql` dengan action `data_list`.

### Changed

- Katalog modul menyebut `portal-publik` (halaman pengunjung `/front`).
- Katalog modul menyebut `berita`, `berita-entry`, dan `berita-view`. `fw-berita` ditandai sebagai modul lama yang disembunyikan.

### Fixed

- Setiap diagram memakai store Vue Flow sendiri, supaya beberapa alur di satu halaman tidak saling menimpa.
