# Changelog: presentation

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — kelompok katalog Beranda

### Changed

- Tujuh modul `home-*` dikelompokkan **Beranda** (bukan Dasbor & laporan), selaras section sidebar `003;BERANDA`.

## 2026-10-28 — katalog beranda persona

### Added

- Tujuh modul beranda persona di katalog: `home-developer`, `home-admin`, `home-unit-pemohon`, `home-approver`, `home-approver-pengadaan`, `home-legal`, `home-executive`.
- Kode grup `approver-pengadaan` (`G.apprProc`) dan kartu aktor Approver Pengadaan.

## 2026-10-28 — hapus aktor keu/kepatuhan/penilai-vendor

### Removed

- Kartu aktor Keuangan, Kepatuhan, dan Penilai Vendor dari katalog (selaras skrip `421`).

## 2026-10-28

### Changed

- Grant RBAC **hanya** grup `developer` — skrip `398_presentation_developer_only_rbac.sql` (semua grup bisnis lain dicabut).
- Grant RBAC grup `unit-pemohon` dicabut — skrip `391_unit_pemohon_dashboard_rbac.sql` (menu Penjelasan Sistem tidak tampil untuk unit pemohon).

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
