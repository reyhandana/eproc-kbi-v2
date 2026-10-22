# Changelog: stage-negosiasi

## 2026-10-22 — tautan ke kertas kerja

### Added
- Aksi kebab **Buka kertas kerja** pada daftar (membuka `procurement-process` untuk paket baris). Modul tetap menerima `payload.paket_tahap_id` dari panel kertas kerja.


## 2026-10-22 — nomor baris daftar

### Added
- Kolom **No** (nomor urut lintas halaman) pada daftar tahap.

### Changed
- Rapikan atribut `DataTable` / pemisah teks sekunder (·).


## 2026-10-22

### Changed
- `module_id` diganti menjadi `stage-negosiasi` (label menu tidak berubah).

## 2026-10-14

### Added
- Modul baru `negosiasi` (menu sendiri): daftar per paket (kartu ringkasan, filter tahun/status/cari, urut server, paginasi, export CSV, kolom aksi) + detail.
- Registrasi modul, aksi, hak, dan tautan `md_tahap_module` (skrip `176_register_evaluasi_teknis_negosiasi_modules.sql`).

### Changed
- Logika negosiasi dipindah dari `paket/stages/klarifikasi_negosiasi/{service,helpers}.ts` ke `_shared/eprocNegosiasiService.ts` / `eprocNegosiasiHelpers.ts` (file lama re-export). Ditambah `negoList` (daftar) dan `paket_status` pada detail.
- Tautan panel tahap di detail paket kini membuka modul ini.

### Fixed
- (kosong)

### Removed
- (kosong)
