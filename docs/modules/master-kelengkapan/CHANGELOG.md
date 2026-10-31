# Changelog: master-kelengkapan

## 2026-10-31 — berlaku per tipe penyedia

### Added
- Kolom `berlaku_tipe` (`perorangan`, `badan`, `semua`) pada jenis kelengkapan dan pilihan yang sama di dialog. Skrip `474_vendor_kelengkapan_berlaku_tipe_period.sql`.

## 2026-10-31 — tautan jenis dokumen

### Added

- Pilihan jenis dokumen pada jenis kelengkapan yang berbentuk berkas. Nilai yang disimpan adalah `jenis_dokumen_kode`.

## 2026-10-30 — laporan keuangan audited

### Added
- Jenis kelengkapan `LAP_KEUANGAN_AUDIT` dan `LAP_KEUANGAN_NONAUDIT` (skrip `466_vendor_keuangan_audited.sql`).
- Persyaratan tender `REQ_LK_AUDIT` dipetakan hanya ke laporan audited. `REQ_LK` menerima audited atau non-audited.

## 2026-10-30 — AHU & wajib onboarding

### Added
- Kolom dan isian **Wajib onboarding (profil penyedia)** (`is_onboarding_required`) pada daftar dan dialog jenis kelengkapan.

### Changed
- API `type_save` menyimpan `is_onboarding_required`.

## 2026-10-30
- Daftar memakai chrome yang sama dengan modul request: breadcrumb, filter, tabel, dan paginasi.

### Added

- Katalog jenis kelengkapan penyedia.
- Jenis form profil: Identitas (satu slot), PIC, Alamat, Manajerial, Pembayaran, Pengalaman. Skrip `463_seed_kelengkapan_profil.sql`.

### Changed

- (tidak ada)

### Fixed

- (tidak ada)

### Removed

- (tidak ada)
