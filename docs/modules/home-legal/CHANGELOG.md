# Changelog: home-legal

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — Unreleased / v0.1

### Added

- Modul beranda persona `legal`: sapaan, 4 KPI kontrak (draf, menunggu, aktif, selesai tahun ini), beban kerja, perlu tindakan, daftar kerja draf/pending, antrian menunggu, akses cepat, aktivitas.
- Handler `data_list` / `stats_summary` / `picklist_user_instansi`; live + dummy payload identik.
- Registrasi RBAC skrip `430_insert_home-legal_module.sql` (grup `developer` + `legal`).

### Changed

- Menu section `003;BERANDA;ti ti-home/` (bukan `005;Dashboard`) — skrip insert `430` dan `435_menu_home_persona_section_beranda.sql`.

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
