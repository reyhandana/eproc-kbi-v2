# Changelog: rbac-eproc

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — Beranda Pengadaan hanya tim-pengadaan

### Changed

- Grant modul/action `dashboard` dicabut dari `approver`, `approver-pengadaan`, dan `executive` — skrip `436_dashboard_rbac_tim-pengadaan_only.sql`. Menu **Beranda Pengadaan** hanya `tim-pengadaan` (+ `developer`).

## 2026-10-28 — first-load beranda persona

### Changed

- `fw_groups.meta.first_load_module` tujuh persona → `home-*` (skrip `434_home_persona_first_load.sql`): `developer` → `home-developer`, `admin-sistem` → `home-admin`, `unit-pemohon` → `home-unit-pemohon`, `approver` → `home-approver`, `approver-pengadaan` → `home-approver-pengadaan`, `legal` → `home-legal`, `executive` → `home-executive`.
- Grant modul/action `dashboard` dicabut dari `unit-pemohon`.
- `tim-pengadaan` tetap `dashboard`; `vendor` tetap `vendor-dashboard`.

## 2026-10-28 — hapus keu, kepatuhan, penilai-vendor

### Removed

- Grup `keu`, `kepatuhan`, dan `penilai-vendor` beserta membership + grant modul/action — skrip `421_delete_fw_groups_keu_kepatuhan_penilai-vendor.sql`.
- Hak putusan tagihan, sinkron bayar, pelepasan retensi, dan penilaian kinerja penyedia tetap di `developer` / `tim-pengadaan`.

## 2026-10-28 — approver-pengadaan: request-inbox baca saja

### Added

- Grup `approver-pengadaan`: modul `request-inbox` (baca; tanpa `inbox_mark_ready` / tanpa `procurement-paket-edit` — tidak ada Buat Paket) — skrip `420`.

## 2026-10-28 — approver-pengadaan: Monitoring PR + section operasional

### Added

- Grup `approver-pengadaan`: grant `request-monitoring` + semua modul aktif di section **Procurement**, **Procurement Stage**, **Vendor Management**, **Dashboard** (`419_approver-pengadaan_procurement_dashboard_rbac.sql`).

## 2026-10-28 — Executive: dashboard + inbox + Monitoring PR saja

### Changed

- Grup `executive` dibatasi ke modul dashboard (`dashboard`, `dashboard-*`, `contract-dashboard`), `inbox`, `request-monitoring`, plus panel `berita-view` (baca dari inbox).
- Skrip `403_executive_rbac_dashboard_inbox_monitoring.sql`; matriks `351` diselaraskan.

## 2026-10-28 — Approver tanpa section Pre Procurement

### Changed

- Grup `approver` dicabut dari **semua** modul sidebar section **Pre Procurement** (`split_part(fw_modules.menu,';',2) = Pre Procurement`) — skrip `402_approver_revoke_pre_procurement_section_rbac.sql`; matriks `351` diselaraskan (request-inbox, request-summary, procurement-request, procurement-request-approval, procurement-paket-view).

## 2026-10-26 — Sync RBAC modul per grup bisnis

### Added

- Skrip `docs/database/script/351_sync_rbac_modules_per_business_group.sql` — replace matriks `fw_group_has_modules` + semua `fw_group_has_actions` untuk 9 grup bisnis (unit-pemohon, approver, tim-pengadaan, keu, kepatuhan, legal, penilai-vendor, vendor, executive); tidak menyentuh `developer` / `admin-sistem`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-09-04 — Plan 02 Task 1

### Added

- Skrip `docs/database/script/029_insert_eproc_groups.sql` — seed 12 `fw_groups` aktor bisnis eProcurement (idempoten).
- `SPEC.md` — matriks group → modul (Tech Spec §7, termasuk baris `developer`).
- Dokumentasi bahwa assign modul/action dilakukan di plan modul berikutnya.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
