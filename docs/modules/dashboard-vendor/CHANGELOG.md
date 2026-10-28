# Changelog: dashboard-vendor

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — tenant dari jabatan aktif

### Fixed

- Handler tidak lagi memakai `resolveTenantId` / meta sesi (`tenant_id` wajib). Tenant konfigurasi diambil dari jabatan aktif; UI mengirim `user_jabatan_id` lewat `useActorWorkContext`.

### Added

- Action `user_jabatan_list` (skrip `407`) dan Select jabatan aktif bila user punya lebih dari satu penempatan.

## 2026-10-26

### Added

- Di bawah sebaran provinsi dan peta: kelengkapan dokumen administrasi, distribusi bidang usaha, jenis badan usaha, kanal pendaftaran, serta monitoring dokumen yang akan berakhir dan usia antrean verifikasi.
- Di bawah kartu ringkasan: perhatian dokumen yang mendekati masa berlaku, antrean verifikasi, dan perbaikan data yang menunggu penyedia.
- Setiap kelompok kartu punya judul bagian: registrasi dan onboarding, sebaran wilayah, profil penyedia, monitoring, dan daftar. Ringkasan populasi tidak memakai judul bagian.
- Judul modul memakai huruf kapital. Subjudul modul disembunyikan.
- Bilah pencarian dihilangkan. Tombol Filter berada di header, di samping tombol muat ulang.

### Changed

- Header modul memakai breadcrumb dan judul polos, selaras modul daftar seperti permintaan pengadaan.
- Filter status, klasifikasi, provinsi, tipe, periode, dan tahun tren dipindah ke dialog. Bilah atas hanya pencarian dan tombol Filter.
- Catatan klasifikasi usaha dan tren pendaftaran berada di dalam kartu masing-masing, di bawah chart. Ketiga kartu chart (klasifikasi, status, tren) satu baris dengan rasio 1:1:2.
- Peta sebaran penyedia dipindah ke samping grafik provinsi dan memakai Leaflet dengan pin serta ubin OpenStreetMap.
- Tren menampilkan batang registrasi dan garis aktivasi. Aktif berarti status administrasi `active` pada bulan pendaftaran, bukan penilaian kinerja.
- Daftar penyedia hanya menampilkan 10 pendaftaran paling baru, tanpa paginasi.
- Mode data di header memakai indikator lampu: REAL-TIME saat data langsung, DATA DEMO saat data contoh.
- Data demo populasi penyedia memakai 1.253 vendor.
- Distribusi bidang usaha dan jenis badan usaha menampilkan kalimat insight di bawah chart.
- Padding kiri-kanan `dv-scroll` mengikuti `--fw-content-padding`.

### Removed

- Bagian Aktivitas beserta kartu penyedia terbaru dan aktivitas terbaru.
- Kartu top nilai kontrak, kinerja penyedia, dan tabel top transaksi penyedia dari tampilan.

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
