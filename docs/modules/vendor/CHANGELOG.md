# Changelog: vendor

## 2026-09-08

### Added

- Chrome list/detail `EprocDomainCard` + `AppTable` (toolbar `AppTableSearchBar`, paginator di `#footer`).

### Changed

- UI list/detail: ganti shell `ev-shell` agar selaras pola Card `master-data-metode`. Tab anak, dialog, handler, dan RBAC tidak berubah.

## 2026-09-07

### Added
- Blast vendor (FSD-9.6): action `vendor_blast_send`, tabel `vendor_blast`, UI dialog, flag `blast_vendor_enabled`.

### Changed
- module_id diganti: hapus prefiks `eproc-` (folder, handler, Vue, registrasi RBAC, SPEC). Migrasi live: `docs/database/script/055_rename_module_id_drop_eproc_prefix.sql`.

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-09-04 — Fix: rating 0–100 + UX minor

### Fixed

- DDL `034`: `vendor_rating_rata` → `NUMERIC(5,2)` (skor FSD-9.4 0–100).
- Helper: validasi skor indikator 0–100; `vendorHasPaketBerjalan` false bila `paket_status` belum ada.
- UI: `openDetail` error hanya `AppPageAlert`; setelah `vendor_insert` own-data → `loadList` (bukan openDetail paksa).

### Changed

- `SPEC.md` — dokumentasi `NUMERIC(5,2)` + rentang skor 0–100.

## 2026-09-04 — Plan 05 Task 2

### Added

- Handler `apps/mod/vendor/vendor.ts` — semua action plan; `vendor_insert` transaksi `fw_users` (hash `ctx.hashPassword`) + group `vendor` + `vendor` + `vendor_user`.
- `helpers.ts` — `resolveVendorId`, own-data gate, gate model verifikasi, kunci update paket berjalan.
- UI `vendor.vue` + CSS — list/detail shell, tab Dokumen / Verifikasi / Blacklist / Kinerja / Helpdesk.
- Tes unit `helpers.test.ts` (resolveVendorId, own-data, verification gate).

### Changed

- `SPEC.md` — status Implemented; keputusan MVP model non-`drt_simple` = pesan “belum aktif”; aturan kunci `paket` defensif.

## 2026-09-04 — Plan 05 Task 1

### Added

- `SPEC.md` — flow registrasi (trx `fw_users`+`vendor`+`vendor_user`), 3 model verifikasi, own-data, blacklist MVP direct, skor, helpdesk, hubungan usulan/paket, matriks action plan.
- Skrip `docs/database/script/034_create_vendor_tables.sql` — DDL 9 tabel domain vendor + constraint/index.
- Skrip `docs/database/script/035_insert_vendor_module.sql` — registrasi `fw_modules` / `fw_actions` + RBAC per action.

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
