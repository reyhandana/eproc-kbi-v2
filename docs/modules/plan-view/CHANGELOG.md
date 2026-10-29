# CHANGELOG — plan-view

## 2026-10-29

### Added

- Modul `plan-view` (handler, UI selaras `request-view`, composable `usePlanView`).
- Skrip RBAC `458_insert_plan-view_module.sql`.

### Changed

- `plan` dan `plan-monitoring` hanya daftar; detail inline dihapus.
- `request-view` milestone RUP membuka `plan-view`.

### Removed

- `PlanDetailView.vue`, `PlanMonitoringDetailView.vue`.
