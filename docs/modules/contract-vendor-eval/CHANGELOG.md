# Changelog: contract-vendor-eval

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-24 — v0.1

### Added

- Modul `contract-vendor-eval`: form indikator berbobot, ajukan, tinjau, setujui, kunci, dan revisi final yang wajib alasan.
- Tabel `vendor_performance_criterion`, `vendor_performance_review`, dan `vendor_performance_scores` di `docs/database/script/288_vendor_performance.sql`. Bobot indikator aktif harus 100 persen.
- Registrasi RBAC di `docs/database/script/289_insert_contract-vendor-eval_module.sql` untuk `developer`, `penilai-vendor`, dan `tim-pengadaan`, plus baca untuk `contract-owner` dan `executive`.
- Rekap nilai final per penyedia. Skor tidak menonaktifkan penyedia.
- Tab Evaluasi pada detail kontrak membuka modul ini.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
