# Changelog: stage-beauty-contest

## 2026-10-23 — UI daftar khusus panitia

### Changed
- `BcListView`: daftar tidak lagi membedakan peran penyedia/panitia di UI; aksi panitia (detail, jadwal, menu kebab) selalu tampil sesuai RBAC; teks keadaan kosong khusus panitia.
- Tombol/dialog kehadiran penyedia, bahan paparan, dan ruang chat dihapus dari daftar (penyedia memakai modul/alur lain bila ada).

## 2026-10-23 — berita acara setelah sesi selesai

### Changed
- Menu kebab **Berita acara** hanya untuk sesi yang sudah ditandai selesai.

## 2026-10-23 — akses penyedia ke chatroom

### Added
- Daftar (tampilan penyedia): ikon **Buka ruang sesi E-Beauty Contest** pada sesi E-Beauty Contest yang tidak dibatalkan; membuka `stage-beauty-contest-process` (chat panitia ↔ penyedia). Lihat `docs/modules/stage-beauty-contest-process/SPEC.md`.

## 2026-10-23 — metode E-Beauty Contest, bahan paparan, lampiran

### Changed
- Metode **Hybrid** diganti **E-Beauty Contest** (kode DB tetap `hybrid`, seperti E-Aanwijzing): berlangsung di sistem, tanpa lokasi/tautan meet.
- "Bahan Beauty Contest" diganti **Lampiran** (jenis berkas `lampiran`; data lama `materi` tetap terbaca sebagai lampiran).

### Added
- Jenis berkas `paparan`: pada sesi E-Beauty Contest yang masih aktif, **penyedia mengunggah/menghapus bahan paparan** sendiri (daftar Beauty Contest → ikon *Bahan paparan*; dialog `BcPaparanDialog`); panitia melihatnya di ruang kerja (*Bahan Paparan Penyedia*) dan detail riwayat.
- Skrip `258_beauty_contest_vendor_hapus_paparan.sql` (grup `vendor` boleh `beauty_contest_berkas_delete`; server membatasi ke paparan miliknya, E-Beauty Contest, sesi aktif).

## 2026-10-23 — sesi per penyedia

### Changed
- Model baru: **satu sesi = satu penyedia**, banyak sesi aktif dalam satu tahap, riwayat dan pembatalan tetap tersimpan (skrip 256). Daftar kini satu baris per sesi (kolom Penyedia, Kehadiran/Skor; filter status termasuk *Dibatalkan*).
- Panitia membuka setup/ruang kerja/berita acara/detail lewat modul `stage-beauty-contest-{edit,process,ba,view}`; penyedia tetap mengirim kehadiran dari daftar ini.
- `sesiGet`/`sesiUpsert`/`presensiSet`/`presensiVerifikasi`/`skorSet` bekerja per `beauty_contest_sesi_id`.

### Removed
- Layar detail dan dialog jadwal/skor/verifikasi/berkas di modul ini (dipindah ke modul turunan di atas).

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
