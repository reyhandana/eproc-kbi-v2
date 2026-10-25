# Changelog: stage-aanwijzing

## 2026-10-23 — UI daftar khusus panitia

### Changed
- `AanwijzingListView`: cabang UI peran penyedia dihapus; teks keadaan kosong khusus panitia. Backend `summary.peran` tidak lagi dibaca di daftar.

## 2026-10-22 — tampilan detail dihapus

### Removed
- Tampilan detail aanwijzing (tab Detail, Daftar Hadir, Forum, Finalisasi, Berkas) beserta dialog turunannya (form jadwal, presensi, verifikasi, finalisasi, berkas) dan CSS/helper pendukung.
- Action `aanwijzing_get/upsert/batal/presensi_set/presensi_verifikasi/tanya_insert/jawab/finalisasi_set/berkas_upload/berkas_delete` dari handler modul (layanan `_shared` tetap dipakai modul lain). Skrip pencabutan RBAC: `252_stage_aanwijzing_hapus_action_detail.sql`.

### Changed
- Judul paket / ikon mata membuka kertas kerja; aksi jadwal membuka dialog `stage-aanwijzing-edit`; daftar dimuat ulang setelah simpan. Modul tidak lagi membaca `payload.paket_tahap_id`.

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
- `module_id` diganti menjadi `stage-aanwijzing` (label menu tidak berubah).

## 2026-10-22 — batal + riwayat

### Added
- `aanwijzing_batal`: batalkan meeting aktif (alasan wajib); status `dibatalkan` + kolom jejak.
- Banyak baris per tahap: unique parsial hanya satu aktif; `get`/`list` mengutamakan aktif + `riwayat[]`.

### Changed
- `aanwijzing_upsert` setelah batal membuat baris baru.
- Skrip `236_aanwijzing_batal_riwayat.sql`.

## 2026-10-14

### Added
- Modul baru `aanwijzing` (menu sendiri): daftar aanwijzing per paket (kartu ringkasan, filter tahun/status/cari, urut server, paginasi, export CSV, kolom aksi) + detail (jadwal, daftar hadir, forum, finalisasi, berkas) untuk panitia dan penyedia.
- `_shared/eprocTahapContext.ts` (+tes): util bersama modul tahap (tenant, aktor penyedia & own-data, audit, notifikasi, muat `paket_tahap`).
- Skrip `170_register_aanwijzing_module.sql`: registrasi modul, aksi, hak (developer, tim-pengadaan, vendor), tautan `md_tahap_module`.

### Changed
- Logika aanwijzing dipindah dari `paket/stages/aanwijzing/{service,helpers}.ts` ke `_shared/eprocAanwijzingService.ts` / `eprocAanwijzingHelpers.ts` (file lama kini re-export). Perilaku tahap di `paket` tidak berubah.
- Penyedia kini wajib terdaftar pada paket (undangan/apply) untuk membuka detail; unggah berkas penyedia dibatasi ke bukti kehadiran di folder sendiri; `bukti_url` penyedia divalidasi.
- Tautan "Buka Aanwijzing" di panel tahap detail paket (`paket/proses-service.ts`).

### Fixed
- (kosong)

### Removed
- (kosong)
