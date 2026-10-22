# Changelog: paket-pekerjaan

## 2026-10-22

### Changed
- Menu dipindah dari section Procurement ke section sendiri "Vendor" (kode 015, di bawah Inventory) — skrip `254_menu_paket-pekerjaan_section_vendor.sql`. Hak akses tidak berubah.

## 2026-10-12 (2)

### Fixed
- Aksi gerbang `tahap_get` dan `tahap_act` didaftarkan (skrip `169_register_aksi_gerbang_stage_tahap.sql`); dispatcher memeriksa `{option}_{action}` sebelum handler, sehingga panel tahap penyedia ditolak. Hak per tahap (`tahap_{kode}_*`) tetap dicek di handler.

## 2026-10-12

### Added
- Ikuti Tahapan: detail Paket Saya memuat stepper tahapan + panel per tahap. Vendor Stage Registry (`stages/`), aksi `tahap.list|get|act` dengan RBAC `tahap_{kode}_get|act`.
- Tahap interaktif untuk penyedia: Aanwijzing (kehadiran + bukti, tanya jawab), Beauty Contest (kehadiran + bukti), Pemasukan SPH (harga tersegel + dokumen, status pemeriksaan), Masa Sanggah (ajukan + dokumen). Tahap lain lihat-saja (hasil penetapan tanpa nilai, kontrak milik pemenang).
- `_shared/eprocBiddingRules.ts` (aturan harga/jendela ronde, dipakai bersama `bidding`).
- Skrip `166_register_paket_pekerjaan_tahap.sql` (aksi tahap untuk developer + vendor).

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
