# Changelog: stage-masa-sanggah

## 2026-10-23 — UI panitia saja

### Changed
- Daftar dan detail hanya alur panitia: catat/tinjau sanggah (`SanggahDialog`); teks aksi **Catat sanggah**; empty state panitia.
- Dihapus blok UI penyedia (ajukan sanggah, dokumen) serta komponen `SanggahFormDialog` / `SanggahDokumenDialog` dari modul ini (salinan tetap ada di `paket-pekerjaan`).

### Removed
- UI vendor/penyedia di `MasaListView` / `MasaDetailView` (backend/RBAC penyedia tidak diubah).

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
- `module_id` diganti menjadi `stage-masa-sanggah` (label menu tidak berubah).

## 2026-10-14

### Added
- Modul baru `masa-sanggah` (menu sendiri): daftar masa sanggah per paket (kartu ringkasan, filter tahun/status/cari, urut server, paginasi, export CSV, kolom aksi) + detail untuk panitia (seluruh sanggah, catat, tinjau, putuskan) dan penyedia (sanggah sendiri, ajukan, dokumen).
- Skrip `172_register_masa_sanggah_module.sql`: registrasi modul, aksi, hak (developer + tim-pengadaan tanpa `ajukan`, vendor own-data), tautan `md_tahap_module`.

### Changed
- Logika masa sanggah dipindah dari `paket/stages/masa_sanggah/{service,helpers}.ts` ke `_shared/eprocSanggahService.ts` / `eprocSanggahHelpers.ts` (file lama kini re-export). `sanggahGet`/`sanggahDokumen*` kini mengenali aktor penyedia (own-data); perilaku panitia tidak berubah. Pengajuan sanggah penyedia memakai layanan yang sama.
- Tautan "Buka Masa Sanggah" di panel tahap detail paket (sebelumnya mengarah ke modul `evaluasi`).
- Notifikasi pengajuan sanggah ke PIC paket kini membuka modul `stage-masa-sanggah`.

### Fixed
- (kosong)

### Removed
- (kosong)
