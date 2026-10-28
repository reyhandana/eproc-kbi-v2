# Changelog: dashboard

## 2026-10-28 — RBAC hanya tim-pengadaan

### Changed

- Grant modul/action `dashboard` (Beranda Pengadaan) dicabut dari `approver`, `approver-pengadaan`, dan `executive` — skrip `436_dashboard_rbac_tim-pengadaan_only.sql`. Sisa akses: `developer` + `tim-pengadaan`.

## 2026-10-28 — section BERANDA

### Changed

- Menu `dashboard` (Beranda Pengadaan) pindah ke `003;BERANDA;ti ti-home/` — skrip `435_menu_home_persona_section_beranda.sql`. Analitik tetap di `005;Dashboard`.

## 2026-10-28 — cabut unit-pemohon dari beranda PIC

### Changed

- Grup `unit-pemohon` tidak lagi memakai `dashboard` sebagai beranda; grant modul/action dicabut — skrip `434_home_persona_first_load.sql`. First-load unit pemohon → `home-unit-pemohon`. Modul ini tetap beranda `tim-pengadaan` saja.

## 2026-10-28 — tenant dari jabatan (bukan meta sesi)

### Fixed
- Error “Data sesi organisasi tidak ditemukan” saat meta user tanpa `tenant_id`.
- Handler memakai penempatan jabatan utama → `config_tenant_id` organisasi/instansi (`resolveActorConfigTenantId`).

## 2026-10-28 — Menu sidebar Beranda Pengadaan

### Changed

- Modul `dashboard`: `onmenu=1`, nama menu **Beranda Pengadaan**, section `005;Dashboard`, ikon `ti ti-home`, `sort_order=0` — skrip `392_dashboard_onmenu_sidebar.sql`.

## 2026-10-28 — RBAC approver (dashboard permintaan)

### Changed

- Otoritas modul `dashboard-permintaan` untuk grup `approver` dicabut; `first_load_module` approver yang masih `dashboard-permintaan` → `request-approval` — skrip `397_approver_revoke_dashboard-permintaan_rbac.sql`.

## 2026-10-28 — RBAC unit-pemohon

### Changed

- Grup `unit-pemohon` diberi grant modul `dashboard` (`data_list`, `stats_summary`) dan `first_load_module` → `dashboard` — skrip `391_unit_pemohon_dashboard_rbac.sql`.
- Otoritas modul `dashboard-permintaan` dan `presentation` (Penjelasan Sistem) untuk `unit-pemohon` dicabut (first-load persona diganti ke `dashboard`).

## 2026-10-27 — beranda PIC tim pengadaan

### Added

- Beranda pekerjaan PIC: sapaan, 4 KPI, beban kerja, perlu tindakan, paket prioritas (maks. 8), antrian approval (maks. 8), akses cepat, aktivitas terakhir.
- Handler `data_list` + `stats_summary` dengan payload `ProcurementHomeSummary` (live/dummy selaras rule dashboard source).
- UI `DashboardHomeView` dan token `--dh-*` (acuan visual `vendor-dashboard`).
- Skrip RBAC dan first-load: `docs/database/script/378_dashboard_home_pengadaan_rbac.sql` (grant hanya `developer` + `tim-pengadaan`).

### Changed

- Isi modul diganti dari beranda generik FW (customer, order, heatmap) menjadi beranda pengadaan own-data untuk grup `tim-pengadaan`.
- First-load grup `tim-pengadaan` → modul `dashboard`; grup lain diarahkan ke persona masing-masing bila `first_load_module` masih kosong.

### Fixed

- `unit_nama` memakai organisasi dari struktur user, fallback meta; kegagalan struktur tidak menggagalkan beranda.
- Caption nilai HPS dipindah ke kartu Paket PIC Saya; kartu Selesai hanya “paket selesai”.
- Tahun selesai paket memakai `paket_tanggal_selesai` bila ada, bukan OR dengan `created_at`.

### Removed

- Heatmap customer (`CustomerHeatmap`, Leaflet), feed berita/pengumuman di beranda.
- Chart.js / `primevue/chart` dan komponen welcome lama (`dashboardWelcomeData`, `dashboardContent`, model customer/order).
