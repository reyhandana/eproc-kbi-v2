# Changelog: contract-vendor-eval-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — grup penilai-vendor dihapus

### Changed

- Form skor hanya `developer` / `tim-pengadaan`. Skrip `421`.

## 2026-10-24 — v0.1

### Added

- Modul form tab `contract-vendor-eval-edit`: skor indikator berbobot, ringkasan, dan kelengkapan.
- Action `data_list`, `criterion_list`, `review_get`, `review_upsert`.
- Registrasi RBAC di `docs/database/script/296_insert_contract-vendor-eval-edit_module.sql` (belum dieksekusi) untuk `developer`, `penilai-vendor`, dan `tim-pengadaan`.
- Composable `useContractVendorEvalEdit`. Event `fw:vendor-eval-saved` setelah simpan.
- Simpan Draft tetap di form. Simpan & Lanjutkan menutup tab. Keduanya menolak skor yang belum lengkap.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
