# Changelog: stage-evaluasi-teknis

## 2026-10-22

### Changed
- `module_id` diganti menjadi `stage-evaluasi-teknis` (label menu tidak berubah).

## 2026-10-14

### Added
- Modul baru `evaluasi-teknis` (menu sendiri): daftar per paket (kartu ringkasan, filter tahun/status/cari, urut server, paginasi, export CSV, kolom aksi) + detail.
- Registrasi modul, aksi, hak, dan tautan `md_tahap_module` (skrip `176_register_evaluasi_teknis_negosiasi_modules.sql`).

### Changed
- Logika penilaian teknis dipindah dari `paket/stages/evaluasi_teknis/{service,math}.ts` ke `_shared/eprocEvaluasiTeknisService.ts` / `eprocPenilaianMath.ts` (file lama re-export; tes rumus ikut dipindah). Ditambah `penilaianList` (daftar) dan `paket_status` pada detail.
- Tautan panel tahap di detail paket kini membuka modul ini.

### Fixed
- (kosong)

### Removed
- (kosong)
