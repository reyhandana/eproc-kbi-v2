# Changelog: dashboard-procurement

## 2026-10-29

### Fixed
- Subquery tahap ongoing `list_monitoring` / `stats_summary` tidak lagi `WHERE AND` setelah `tenant_id` dihapus dari `paket_tahap` (syntax error Postgres).
- Live kosong: scope dashboard memakai `instansi_id` actor (`user_instansi`), bukan `instansi.tenant_id` konfigurasi — selaras kolom `paket.instansi_id` pasca migrasi.

## 2026-10-27

### Added
- Lima chart ApexCharts baru di `stats_summary.charts`: `masuk_selesai` (tren masuk vs selesai), `pagu_hps`, `jenis`, `pic` (top 10 paket aktif), `hps_metode`.
- Helper prioritas di `helpers.ts`: `resolveTenggat`, `hariRelatif`, `isPerluTindakan`, builder seri bulanan; unit test `helpers.test.ts`.

### Changed
- `list_monitoring` ditampilkan sebagai **Daftar Paket Prioritas** (tenggat aturan C, `perlu_tindakan`, sort default prioritas); whitelist sort ditambah `tenggat`, `paket_hps`, `perlu_tindakan`.
- Chart `bulanan` tetap opsional di payload (legacy); UI memakai `masuk_selesai`.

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
