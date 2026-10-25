# Changelog: dashboard-vendor

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-25

### Added

- Statistik populasi penyedia: lima KPI status, insight, donut klasifikasi/status, tren pendaftaran, sebaran provinsi, serta marker koordinat relatif.
- Top nilai kontrak, panel kinerja final, bidang usaha berhalaman, penyedia terbaru, aktivitas terbaru, top transaksi dengan tren enam bulan, dan tabel penyedia server-side.
- Helper murni dan tes untuk predikat skor, bucket klasifikasi, blacklist aktif, koordinat, filter facet, persen, dan whitelist urutan.
- Action baca `list_vendor` serta payload live/dummy populasi yang seragam.

### Changed

- Nama tampilan modul diganti menjadi **Dashboard Penyedia** (`module_id` tetap `dashboard-vendor`).
- Peran modul untuk staf pengadaan, pengelola master, pimpinan, dan administrator (statistik populasi penyedia).
- Handler dan facade hanya menyajikan agregat populasi tenant; tidak lagi menyelesaikan identitas vendor akun yang login.
- UI memakai ApexCharts lokal, metadata `fw_modules`, filter populasi, deep-link shell ke `vendor` dan `contract-vendor-eval`, serta keadaan loading/error/empty.
- Metadata target menjadi `005;Dashboard`, `onview=tabpanel`, dan `sort_order=4`.

### Removed

- Akses grup `vendor` pada modul dan seluruh action `dashboard-vendor`.
- Widget own-data berupa kelengkapan profil, dokumen akun, undangan tender akun, dan tombol pembaruan profil.

### Security

- Sumber dummy tetap ditolak di production.
- Semua query populasi dibatasi tenant dan semua action melewati RBAC.
