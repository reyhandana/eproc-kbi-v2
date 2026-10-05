# Changelog: dashboard-vendor

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-05 — v0.1

### Added

- Modul awal: handler `dashboard-vendor.ts` (action `data_list` / `stats_summary`, own-data via `resolveVendorId`).
- Sumber data live/dummy (`dashboardVendorService.ts`, `dashboardVendorServiceLive.ts`, `dashboardVendorDummy.ts`, `dashboardVendorSource.ts`) sesuai rule `fw/13-dashboard-data-source.md`.
- UI `dashboard-vendor.vue` + `components/VendorDashboardView.vue` sesuai mockup "Vendor Portal": KPI, kelengkapan profil (reuse `eprocVendorFormRules.evaluateForm`), perlu tindakan, tender & aanwijzing terbaru, dokumen & legalitas, akses cepat, aktivitas terakhir.
- Skrip registrasi `docs/database/script/151_insert_dashboard-vendor_module.sql`: `fw_modules`, `fw_actions`, RBAC `developer` + `vendor`, dan `first_load_module` grup `vendor` → `dashboard-vendor`.
- SPEC.md modul ini.

### Changed

- (kosongkan bila tidak ada)

### Fixed

- (kosongkan bila tidak ada)

### Removed

- (kosongkan bila tidak ada)
