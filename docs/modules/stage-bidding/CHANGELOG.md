# Changelog: stage-bidding

## 2026-10-22

### Changed
- `module_id` diganti menjadi `stage-bidding` (label menu tidak berubah).
- Daftar ronde: kolom Paket bertumpuk (judul + kode/tahun), jadwal memakai format `DM3Y_JAM`, empty state ikon lingkaran; API list/picklist ikut mengembalikan `paket_kode` + `tahun_anggaran`.
- Layout disamakan dengan stage lain: `pl-page` (breadcrumb dari `fw_modules`, judul, KPI toggle, filter, `DataTable`, paginasi bernomor); detail pakai hero + kartu tabel; shell `EprocDomainCard` / `AppTable` dihapus dari list.

## 2026-10-12

### Changed
- Aturan murni harga/jendela ronde dipindah ke `_shared/eprocBiddingRules.ts` (dipakai bersama `paket-pekerjaan`); `bidding/helpers.ts` meneruskan ekspor.

## 2026-10-05

### Changed
- Pemeriksaan kelengkapan penawaran (verifikasi dokumen, rincian harga, keputusan) dikelola modul `penawaran-harga`; `bidding` tetap pemilik ronde dan pengiriman penawaran tersegel.


## 2026-09-08

### Changed
- UI list/detail memakai `EprocDomainCard` + `AppTable` (pola master-metode); shell custom `eb-shell` dihapus.

## 2026-09-07

### Added
- Reverse Auction (Fase 3): handler `lelang_*` (konfigurasi, buka/tutup, bid + anti-sniping, leaderboard), UI tab Lelang, Stage `_shared/paketStages/lelang`, formula `reverse_auction_lowest`.

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 11 Task 2

### Added

- Handler `apps/mod/stage-bidding/stage-bidding.ts` — `data_list`, `bidding_ronde_*`, `bidding_submission_*`, picklist; validasi submit (peserta included, jendela waktu, ceiling, perbaikan harga, wajib dokumen/harga, sealed); stub `lelang_*` → "Lelang belum aktif (Fase 3)".
- UI `bidding.vue` + CSS — panitia (konfigurasi/buka/tutup/filter peserta/unseal) + vendor (submit sealed).
- Helpers + tes: `helpers.ts` / `helpers.test.ts` (`resolveVendorId` lokal, ceiling/perbaikan, jendela waktu).
- Stage hook di `_shared/paketStages/bidding/` — `validateCanClose` semua ronde `closed` (query Knex, tanpa impor handler bidding).

### Changed

- `SPEC.md` — status Implemented Task 2.

### Fixed

- Action `lelang_leaderboard` diselaraskan ke konvensi FW `option_action` (bukan `lelang_leaderboard_get`) di skrip 048 + SPEC + handler.

### Removed

- (kosong)

## 2026-09-07 — Plan 11 Task 1

### Added

- `SPEC.md` — flow e-Bidding multi-ronde (tiga ilustrasi konfigurasi), validasi submit, own-data vendor, matriks action/RBAC; lelang Fase 3 (DDL + stub actions); batas vs evaluasi/tender/paket.
- Skrip `docs/database/script/047_create_bidding_tables.sql` — DDL `bidding_ronde`, `bidding_ronde_peserta`, `bidding_submission`, `bidding_submission_dokumen`, `lelang`, `lelang_bid` (FK ke `bidding_tipe_ronde` yang sudah ada di 030 — tidak di-CREATE ulang).
- Skrip `docs/database/script/048_insert_bidding_module.sql` — registrasi modul + action MVP + stub lelang Fase 3 + RBAC `developer` / `tim-pengadaan` / `vendor` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
