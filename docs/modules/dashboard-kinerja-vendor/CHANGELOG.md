# Changelog: dashboard-kinerja-vendor

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-27 — layout selaras dashboard-vendor

### Changed

- Header: breadcrumb, judul uppercase, mode lamp REAL-TIME/DATA DEMO, tombol Filter (dialog), refresh ikon-saja — pola sama `dashboard-vendor` / `dashboard-eksekutif` / `dashboard-procurement`.
- Filter inline diganti dialog `AppModalDialog` (tahun, predikat, jenis, pencarian) dengan Reset / Batal / Terapkan.
- Section title memakai `dkv-section-head` untuk Analisis, Peringkat singkat, Penilaian & insight, Peringkat penyedia — tanpa section title langsung di bawah header.
- Padding kiri-kanan scroll mengikuti `--fw-content-padding`; grid chart/card tanpa margin ganda yang meninggalkan celah kosong.

## 2026-10-25

### Added

- Modul baca `dashboard-kinerja-vendor`: predikat, indikator, tren, jenis penilaian, peringkat, dan antrean yang belum dikunci.
- Registrasi menu **Kinerja Penyedia** pada section Dashboard, action `data_list`, `stats_summary`, dan `list_ranking`.
- Lingkup tenant untuk penilai, pengadaan, pimpinan, dan administrator; penanggung jawab kontrak hanya melihat kontraknya.

### Changed

- (tidak ada)

### Fixed

- (tidak ada)

### Removed

- (tidak ada)
