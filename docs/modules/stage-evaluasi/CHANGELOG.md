# Changelog: stage-evaluasi

## 2026-10-23 — rename dari stage-evaluasi-teknis

### Changed
- `module_id` **stage-evaluasi-teknis** → **stage-evaluasi**; judul/menu **Evaluasi**.
- `tahap_kode` **evaluasi_teknis** → **evaluasi**; `tahap_nama` **Evaluasi**.
- Action `evaluasi_teknis_*` → `evaluasi_*`. Service `_shared/eprocStageEvaluasiService.ts`.
- Skrip live: `266_rename_stage-evaluasi-teknis_to_stage-evaluasi.sql`.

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
- `module_id` diganti menjadi `stage-evaluasi` (label menu tidak berubah).

## 2026-10-14

### Added
- Modul baru `evaluasi-teknis` (menu sendiri): daftar per paket (kartu ringkasan, filter tahun/status/cari, urut server, paginasi, export CSV, kolom aksi) + detail.
- Registrasi modul, aksi, hak, dan tautan `md_tahap_module` (skrip `176_register_evaluasi_teknis_negosiasi_modules.sql`).

### Changed
- Logika penilaian teknis dipindah dari `paket/stages/evaluasi/{service,math}.ts` ke `_shared/eprocStageEvaluasiService.ts` / `eprocPenilaianMath.ts` (file lama re-export; tes rumus ikut dipindah). Ditambah `penilaianList` (daftar) dan `paket_status` pada detail.
- Tautan panel tahap di detail paket kini membuka modul ini.

### Fixed
- (kosong)

### Removed
- (kosong)
