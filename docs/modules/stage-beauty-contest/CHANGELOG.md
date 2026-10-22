# Changelog: stage-beauty-contest

## 2026-10-22

### Changed
- `module_id` diganti menjadi `stage-beauty-contest` (label menu tidak berubah).

## 2026-10-14

### Added
- Modul baru `beauty-contest` (menu sendiri): daftar sesi per paket (kartu ringkasan, filter tahun/status/cari, urut server, paginasi, export CSV, kolom aksi) + detail (jadwal, daftar hadir + penilaian, berita acara) untuk panitia dan penyedia.
- Skrip `171_register_beauty_contest_module.sql`: registrasi modul, aksi, hak (developer, tim-pengadaan, vendor), tautan `md_tahap_module`.

### Changed
- Logika beauty contest dipindah dari `paket/stages/beauty_contest/{service,helpers}.ts` ke `_shared/eprocBeautyContestService.ts` / `eprocBeautyContestHelpers.ts` (file lama kini re-export; perilaku tahap di `paket` tidak berubah).
- `sesiList` mendukung penyedia (hanya paket diikuti, sesi terjadwal), jumlah peserta kini dari undangan paket.
- Penyedia wajib terdaftar pada paket untuk membuka detail; unggah berkas penyedia dibatasi ke bukti kehadiran di folder sendiri; `bukti_url` divalidasi; skor/catatan tidak dikirim ke penyedia.
- Tautan "Buka Beauty Contest" di panel tahap detail paket.

### Fixed
- (kosong)

### Removed
- (kosong)
