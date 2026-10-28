# Changelog: berita

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — RBAC pengelola saja

### Changed
- Grant modul `berita` (dan `berita-entry`) hanya `developer`, `admin-sistem`, `tim-pengadaan` — skrip `425_berita_rbac_pengelola_only.sql`; matriks `351` / vendor `345` diselaraskan.
- Pembaca tetap lewat `inbox` + `berita-view`.

## 2026-10-26

### Added

- Contoh 10 berita di `docs/database/script/333_seed_berita_contoh.sql` (publik, unit, vendor, draf, dan arsip).

### Changed

- Daftar ini untuk pengelola. Pembaca pindah ke modul `inbox` lewat `338_insert_inbox_module.sql`.

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)

## 2026-10-25

### Added

- Daftar berita dan pengumuman, filter, ringkasan, dan dialog kategori berjenjang.
- Registrasi `docs/database/script/332_insert_berita_modules.sql`. Tabel di `331_create_berita_tables.sql`.
- Modul `fw-berita` disembunyikan dari menu lewat skrip yang sama.

### Changed

- (kosongkan bila tidak ada)

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
