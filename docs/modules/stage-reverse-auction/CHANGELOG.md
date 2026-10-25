# Changelog: stage-reverse-auction

## 2026-10-23 — UI panitia saja

### Changed
- Daftar dan detail hanya alur panitia: konfigurasi/buka/tutup lelang, leaderboard dengan nama peserta dan kolom waktu; teks aksi **Atur lelang**; kolom bid agregat di daftar.

### Removed
- UI bid penyedia di `LelangListView` / `LelangDetailView` (backend/RBAC `lelang_bid_submit` tidak diubah).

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
- `module_id` diganti menjadi `stage-reverse-auction` (label menu tidak berubah).

## 2026-10-14

### Added
- Modul baru `reverse-auction` (menu sendiri): daftar per paket (kartu ringkasan, filter tahun/status/cari, urut server, paginasi, export CSV, kolom aksi) + detail.
- Registrasi modul, aksi, hak, dan tautan `md_tahap_module` (skrip `177_register_reverse_auction_module.sql`).

### Changed
- Logika lelang untuk modul ini ditulis di `_shared/eprocLelangService.ts` + `eprocLelangHelpers.ts` (aturan murni disalin dari `bidding/helpers.ts`; modul `stage-bidding` tidak diubah). Perbaikan: bid yang tiba setelah waktu habis kini benar-benar menutup lelang (sebelumnya penutupan ikut di-rollback); tanggal konfigurasi divalidasi.
- Penyedia tidak menerima jumlah bid dan harga terendah pesaing pada daftar.
- Tautan panel tahap di detail paket kini membuka modul ini.

### Fixed
- (kosong)

### Removed
- (kosong)
