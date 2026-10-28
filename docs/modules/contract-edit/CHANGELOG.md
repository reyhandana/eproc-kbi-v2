# Changelog: contract-edit

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — grup keu dihapus

### Changed

- Catatan aktor: `keu` tidak lagi disebut (grup dihapus, skrip `421`).

## 2026-10-24 — Form setup meta

### Added

- Modul `contract-edit`: tab penuh judul, jenis, unit, metode progres/bayar, PIC, nilai (baca), dan periode.
- Panel ringkasan dan kelengkapan. Footer Batal, Simpan Draft, Simpan & Lanjutkan.
- `form-rules.ts` beserta tes. Composable `useContractEdit`.
- Event `fw:contract-saved` dengan `open_detail` agar daftar memuat ulang dan membuka profil.
- Picklist PIC `contractPicPicklist` di service kontrak.
- Skrip RBAC `docs/database/script/294_insert_contract-edit_module.sql` (belum dijalankan).

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
