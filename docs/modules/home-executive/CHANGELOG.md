# Changelog: home-executive

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — Unreleased / v0.1

### Added

- Modul beranda persona `executive`: sapaan Portal pimpinan, 4 KPI tenant (RUP disetujui, PR disetujui, paket berjalan, kontrak aktif), beban kerja, perlu tindakan, daftar paket berjalan, antrian kontrak aktif, akses cepat, aktivitas.
- Handler `data_list` / `stats_summary` / `picklist_user_instansi`; live + dummy payload identik.
- Registrasi RBAC skrip `431_insert_home-executive_module.sql` (grup `developer` + `executive`).

### Changed

- Menu section `003;BERANDA;ti ti-home/` (bukan `005;Dashboard`) — skrip insert `431` dan `435_menu_home_persona_section_beranda.sql`.

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
