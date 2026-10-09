# Changelog: paket-pekerjaan

## 2026-10-09

### Added
- Modul baru untuk penyedia: tab Pengumuman (paket tender terbuka yang diumumkan, filter KBLI), wizard Apply (persyaratan, pakta integritas), dan Paket Saya.
- Tabel `paket_apply` dan `paket_apply_dokumen`, registrasi modul + RBAC (skrip `165_create_paket_pekerjaan.sql`).
- `_shared/eprocTenderEligibility.ts` (kelayakan metode/KBLI/status paket) dipakai bersama `tender`.

### Changed
- `isMetodeTerbuka` kini juga mengenali metode baku "Tender" (kode/nama persis `tender`) sebagai terbuka; "langsung" selalu tidak terbuka (berdampak ke modul `tender`).

### Fixed
- (kosong)

### Removed
- (kosong)
