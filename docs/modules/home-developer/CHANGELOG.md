# Changelog: home-developer

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — Unreleased / v0.1

### Added

- Modul beranda persona `developer`: sapaan Portal pengembang, 4 KPI sistem (pengguna aktif, modul aktif, sesi, jejak hari ini), beban kerja, perlu tindakan, daftar modul menu nonaktif, antrian sesi, akses cepat, aktivitas.
- Handler `data_list` / `stats_summary` saja (tanpa picklist instansi); live + dummy payload identik.
- Registrasi RBAC skrip `432_insert_home-developer_module.sql` (grup `developer` saja).

### Changed

- Menu section `003;BERANDA;ti ti-home/` (bukan `005;Dashboard`) — skrip insert `432` dan `435_menu_home_persona_section_beranda.sql`.

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
