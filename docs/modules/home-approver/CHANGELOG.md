# Changelog: home-approver

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — Unreleased / v0.1

### Added

- Modul beranda persona `approver`: sapaan, 4 KPI tugas WME (menunggu, tertunda, diputus minggu ini, antrian), beban kerja, perlu tindakan, daftar kerja, antrian persetujuan, akses cepat, aktivitas.
- Handler `data_list` / `stats_summary` / `picklist_user_instansi`; live + dummy payload identik.
- Registrasi RBAC skrip `426_insert_home-approver_module.sql` (grup `developer` + `approver`).

### Changed

- Menu section `003;BERANDA;ti ti-home/` (bukan `005;Dashboard`) — skrip insert `426` dan `435_menu_home_persona_section_beranda.sql`.

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
