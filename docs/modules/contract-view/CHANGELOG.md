# Changelog: contract-view

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-28 — grup keu dihapus

### Removed

- Aktor `keu` dari lingkup baca profil. Skrip `421`.

## 2026-10-24 — Ubah membuka form

### Added

- Tombol Ubah membuka `contract-edit` lewat `useContractEdit`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- Dialog ubah meta header. Dialog dokumen dan addendum tetap.

## 2026-10-24 — Profil hub

### Added

- Modul `contract-view`: hero, tab ringkasan, sibling, addendum, dokumen, dan riwayat.
- Tab Dokumen: daftar kiri dan `AppDocumentPreview` (PDF/gambar inline, jenis lain unduh).
- Composable `useContractView`. Handler tipis ke service kontrak yang sama.
- Skrip RBAC `docs/database/script/293_insert_contract-view_module.sql` (belum dijalankan).

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
