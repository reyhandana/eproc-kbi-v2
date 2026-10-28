# Changelog: home-unit-pemohon

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — Unreleased / v0.1

### Added

- Modul beranda persona `unit-pemohon`: sapaan, 4 KPI PR, beban kerja, perlu tindakan, daftar kerja, antrian menunggu, akses cepat, aktivitas.
- Handler `data_list` / `stats_summary` / `picklist_user_instansi`; live + dummy payload identik.
- Registrasi RBAC skrip `425_insert_home-unit-pemohon_module.sql` (grup `developer` + `unit-pemohon`).

### Changed

- Menu section `003;BERANDA;ti ti-home/` (bukan `005;Dashboard`) — skrip insert `425` dan `435_menu_home_persona_section_beranda.sql`.

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
