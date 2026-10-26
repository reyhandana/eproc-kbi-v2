# Changelog: dashboard-procurement

## 2026-10-26

### Changed
- Layout diselaraskan dengan `dashboard-vendor` / `dashboard-eksekutif`: breadcrumb, judul uppercase, mode lamp REAL-TIME/DATA DEMO tanpa background, filter dialog, section title, padding kiri-kanan scroll mengikuti `--fw-content-padding`.
- Grid chart dianalisis ulang (6 kolom) agar baris penuh tanpa celah kosong.

## 2026-10-25

### Changed
- Layar menjadi monitoring tender dengan ApexCharts, action `stats_summary`, dan daftar berhalaman `list_monitoring`.

### Removed
- Tab Vendor, PIC, dan Eksekutif.
- Grant grup `vendor` serta action `dash_vendor`, `dash_user`, dan `dash_executive`.

## 2026-09-07

### Added
- Modul `dashboard-procurement` (Plan 15): SPEC, RBAC `056`, handler agregat persona + Pending Approval, UI live mengikuti ref dashboard.
- Deep-link pending approval ke `/m/{module_sumber}` menurut `approval_instance_tipe_dokumen`.
