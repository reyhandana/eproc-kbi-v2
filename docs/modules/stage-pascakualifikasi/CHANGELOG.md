# Changelog: stage-pascakualifikasi

## 2026-10-22

### Changed
- `module_id` diganti menjadi `stage-pascakualifikasi` (label menu tidak berubah).

## 2026-10-14

### Added
- Modul baru `pascakualifikasi` (menu sendiri): daftar per paket (kartu ringkasan, filter tahun/status/cari, urut server, paginasi, export CSV, kolom aksi) + detail untuk panitia (atur penilaian, nilai per kriteria, putuskan lolos/tidak lolos) dan penyedia (hasil sendiri, dokumen kualifikasi).
- Tabel `kualifikasi`, `kualifikasi_peserta`, `kualifikasi_nilai`, `kualifikasi_dokumen` (skrip `174_create_kualifikasi.sql`, dipakai bersama prakualifikasi dan pascakualifikasi) dan registrasi modul + RBAC (skrip `175_register_kualifikasi_modules.sql`).
- `_shared/eprocKualifikasiService.ts` + `eprocKualifikasiHelpers.ts` (19 tes): satu mesin untuk dua tahap.
- StageModule `pascakualifikasi` di `paket`: tahap hanya dapat ditutup setelah semua penyedia dinilai diputuskan.

### Changed
- Tautan "Buka Pascakualifikasi" di panel tahap detail paket.

### Fixed
- (kosong)

### Removed
- (kosong)
