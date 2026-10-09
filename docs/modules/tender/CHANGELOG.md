# Changelog: tender

## 2026-10-09

### Changed
- Fungsi kelayakan apply dipindah ke `_shared/eprocTenderEligibility.ts` (dipakai bersama `paket-pekerjaan`); `isMetodeTerbuka` mengenali metode baku "Tender" sebagai terbuka.

## 2026-10-05

### Changed
- Beauty contest kini dikelola lewat modul `beauty-contest` (sesi, kehadiran terverifikasi, berita acara); aksi `beauty_contest_*` di modul ini tetap berlaku untuk data per penyedia.


## 2026-09-08

### Changed
- UI list/detail memakai `EprocDomainCard` + `AppTable` (pola master-metode); shell custom `et-shell` dihapus.

## 2026-09-07

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-07 — Plan 10 Task 2

### Added

- Handler `apps/mod/tender/tender.ts` — semua action 046: `data_list`, `paket_publik_list`, `undangan_kirim`, `apply_paket`, `aanwijzing_*`, `beauty_contest_*`, picklist; Knex only (tanpa `module('eproc-*')`); own-data via `resolveVendorId` lokal; notifikasi undangan/jawaban via `eprocNotify`.
- UI `tender.vue` + `tender.css` — shell portal + partisipasi, detail info/aanwijzing/BC, dialog undangan/apply/presensi/Q&A/skor.
- `helpers.ts` + `helpers.test.ts` — KBLI intersect, metode terbuka heuristik, merge kandidat undangan (prefer `usulan_vendor`), `resolveVendorId` lokal.

### Changed

- `SPEC.md` status → Implemented Task 2.

## 2026-09-07 — Plan 10 Task 1

### Added

- `SPEC.md` — flow undangan terbatas vs apply terbuka (+ filter KBLI), aanwijzing (jadwal, presensi, Q&A, BA), beauty contest pluggable, own-data vendor, matriks action/RBAC; perluasan `tender_undangan` + `paket_detail.paket_kbli`.
- Skrip `docs/database/script/045_create_tender_tables.sql` — DDL `tender_undangan`, `aanwijzing`, `aanwijzing_presensi`, `aanwijzing_tanya_jawab`, `beauty_contest`; ALTER `paket_detail.paket_kbli`.
- Skrip `docs/database/script/046_insert_tender_module.sql` — registrasi modul + action penuh Task 2 + RBAC `developer` / `tim-pengadaan` / `vendor` / `executive`.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
