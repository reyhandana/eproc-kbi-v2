# CHANGELOG — plan-monitoring

## 2026-10-30

### Changed
- Daftar saja; detail read-only → modul `plan-view` (`usePlanView` + `from_module_id`).
- Dihapus: `PlanMonitoringDetailView.vue`.
- Daftar hanya paket `dikirim`; menu section **Planning** (`457`).

## 2026-10-29

### Added

- Modul `plan-monitoring`: daftar & detail RUP read-only lintas unit instansi untuk tim pengadaan.
- Handler + UI (list/detail) selaras modul `plan`; scope query `instansi` di `eprocPlanService`.
- Skrip RBAC `docs/database/script/455_insert_plan-monitoring_module.sql`.
