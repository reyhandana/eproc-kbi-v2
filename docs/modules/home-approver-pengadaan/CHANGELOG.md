# Changelog: home-approver-pengadaan

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — Unreleased / v0.1

### Added

- Modul beranda persona `approver-pengadaan`: sapaan, 4 KPI (review paket, PR masuk, paket berjalan, monitoring), beban kerja, perlu tindakan, daftar kerja review, antrian PR masuk, akses cepat, aktivitas.
- Handler `data_list` / `stats_summary` / `picklist_user_instansi`; live + dummy payload identik.
- Registrasi RBAC skrip `429_insert_home-approver-pengadaan_module.sql` (grup `developer` + `approver-pengadaan`).

### Changed

- Menu section `003;BERANDA;ti ti-home/` (bukan `005;Dashboard`) — skrip insert `429` dan `435_menu_home_persona_section_beranda.sql`.

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
