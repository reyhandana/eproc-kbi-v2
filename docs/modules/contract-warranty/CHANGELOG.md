# Changelog: contract-warranty

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — grup keu dihapus

### Changed

- Pelepasan retensi hanya `developer` / `tim-pengadaan`. Skrip `421`.

## 2026-10-24 — v0.2

### Added

- Dialog terpisah untuk masa garansi, klaim, tindak lanjut, dan pelepasan retensi (`WarrantyDialog`, `ClaimDialog`, `ResolveDialog`, `RetentionDialog`).

### Changed

- Halaman daftar tetap di `contract-warranty.vue`. Mutasi tidak lagi ditulis di template yang sama dengan tabel.

### Fixed

- (kosong)

### Removed

- (kosong)

## 2026-10-24 — v0.1

### Added

- Modul `contract-warranty`: daftar masa garansi, klaim, tindak lanjut, dan pelepasan retensi.
- Tabel `contract_warranty` dan `warranty_claim` di `docs/database/script/285_contract_warranty.sql`. `starts_at` wajib diisi dan tidak diturunkan dari tanggal BAST.
- Registrasi RBAC di `docs/database/script/286_insert_contract-warranty_module.sql`.
- Pengingat ke PIC bila tanggal selesai masuk 14 hari ke depan.
- Tab Garansi pada detail kontrak membuka modul ini.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
