# Changelog: dashboard-vendor

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-25 — populasi penyedia

### Changed
- Layar dan query diganti agregat populasi: kartu status, klasifikasi, tren pendaftaran, provinsi, kontrak, kinerja, dan daftar.
- Grup `vendor` dicabut lewat skrip `309`. Beranda akun penyedia tetap `vendor-dashboard`.

## 2026-10-25 — tetap dashboard pengadaan

### Changed
- Modul ini tidak menjadi beranda akun penyedia. Beranda grup `vendor` pindah ke `vendor-dashboard` (skrip `308`, menimpa `first_load_module`).
- Layar saat ini masih ringkasan own-data (profil, tender, dokumen, kontrak milik satu penyedia). Statistik agregat penyedia terdaftar belum menggantikan query ini.

## 2026-10-23 — kertas kerja penyedia

### Added
- Akses cepat **Ikuti Tahapan** → `paket-pekerjaan`; aksi pada tender terbaru membuka `procurement-process-vendor` bila ada `paket_id`.

### Changed
- Data demo memakai nama tahap **Bidding** (bukan Pemasukan Penawaran).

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
