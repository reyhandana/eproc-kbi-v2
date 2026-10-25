# Changelog: stage-kualifikasi

## 2026-10-23 — module_id stage-kualifikasi

### Changed
- `module_id` diganti menjadi `stage-kualifikasi` (dari `stage-prakualifikasi`); action `prakualifikasi_*` → `kualifikasi_*`; katalog `tahap_kode = kualifikasi`.
- Modul `stage-pascakualifikasi` dihapus (digabung). Skrip: `269_rename_stage-prakualifikasi_to_stage-kualifikasi.sql`.
- Nomor penilaian baru: `KUAL-{tahun}-{urut}`.

## 2026-10-23 — UI panitia saja

### Changed
- Daftar dan detail hanya tampilan panitia (tanpa cabang `penyedia` di Vue). Unggah dokumen / hasil milik penyedia nanti lewat modul vendor terpisah; backend dan RBAC penyedia tidak diubah.

## 2026-10-23 — satu slot kualifikasi

### Changed
- Sementara satu tahap kualifikasi per paket/metode: sebelum Bidding = Prakualifikasi. Pasangan pasca tidak boleh ditambah. Nanti tahap digabung jadi satu.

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
- `module_id` diganti menjadi `stage-prakualifikasi` (label menu tidak berubah).

## 2026-10-14

### Added
- Modul baru `prakualifikasi` (menu sendiri): daftar per paket (kartu ringkasan, filter tahun/status/cari, urut server, paginasi, export CSV, kolom aksi) + detail untuk panitia (atur penilaian, nilai per kriteria, putuskan lolos/tidak lolos) dan penyedia (hasil sendiri, dokumen kualifikasi).
- Tabel `kualifikasi`, `kualifikasi_peserta`, `kualifikasi_nilai`, `kualifikasi_dokumen` (skrip `174_create_kualifikasi.sql`, dipakai bersama prakualifikasi dan pascakualifikasi) dan registrasi modul + RBAC (skrip `175_register_kualifikasi_modules.sql`).
- `_shared/eprocKualifikasiService.ts` + `eprocKualifikasiHelpers.ts` (19 tes): satu mesin untuk dua tahap.
- StageModule `prakualifikasi` di `paket`: tahap hanya dapat ditutup setelah semua penyedia dinilai diputuskan.

### Changed
- Tautan "Buka Prakualifikasi" di panel tahap detail paket.

### Fixed
- (kosong)

### Removed
- (kosong)
