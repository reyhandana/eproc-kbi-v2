# Changelog: inventory

## 2026-10-27

### Changed
- Layout daftar ke `eproc-master-page` / `pl-page` (breadcrumb, filter, tab di dalam kartu tabel, pager) — rule 32.
- KPI lewat `useListSummaryToggle` (default tersembunyi); flag `inventory_enabled` tetap.
- Hapus chrome legacy `EprocDomainCard` + `AppTable`.

## 2026-09-08

### Changed
- Layout chrome `EprocDomainCard` + `AppTable` (selaras `master-metode`); tab, KPI, dan dialog tetap.

## 2026-09-07

### Added
- Modul `inventory` (Plan 17 Fase 3): SPEC, DDL `070`, RBAC `071` (+ grup `admin-gudang`), handler stok/permintaan/mutasi, UI + KPI, flag `inventory_enabled`.
