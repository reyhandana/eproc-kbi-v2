# Changelog: master-pemetaan

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-11-09 — kualifikasi pra pada tender

### Added
- Skrip `486_seed_kualifikasi_pra_tender.sql`: sisip tahap Kualifikasi (default ya, wajib tidak) setelah Pengumuman pada metode Tender dan Tender Terbatas yang belum memetakan kualifikasi. Jadwal paket yang sudah tersimpan menyusul lewat skrip `487`.

## 2026-10-26 — sembunyikan kode

### Changed
- Daftar metode tidak menampilkan kolom kode. Nama tahap tidak lagi disertai kode, termasuk di pilihan form.

## 2026-10-25 — layout split seperti stage-pengumuman

### Changed

- Halaman master–detail memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu metode/tahap, `DataTable` native, aksi ikon + kebab, pager bernomor). Dialog form tetap `AppModalDialog`.

## 2026-10-23 — kualifikasi satu slot

### Changed
- Pemetaan metode–tahap menolak pra dan pasca sekaligus pada metode yang sama. Sementara hanya satu tahap kualifikasi (jenis mengikuti posisi vs Bidding di paket).

## 2026-09-10 — Flag default tahap

### Added

- Kolom `metode_tahap_default` pada `md_metode_tahap` (skrip `108_alter_md_metode_tahap_default.sql`).
- UI: kolom/toggle **Default** — tahap non-default tidak ikut otomatis saat membentuk pengadaan/paket.

### Changed

- Semantik: **Default** (muncul otomatis) terpisah dari **Wajib** (harus dilalui).

## 2026-09-10 — Rename module_id

### Changed

- module_id / folder diganti dari `master-data-*` menjadi `master-*` (selaras konvensi master lain). Skrip DB: `105_rename_master-data_to_master.sql`.

## 2026-09-08 — Unreleased / v0.2

### Changed

- Layout master–detail 2 kolom: kiri daftar metode, kanan tahap metode terpilih (pola Card `master-metode`).
- Picklist metode menyertakan `tahap_count` dan pencarian kode/nama.

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler `master-pemetaan.ts` (port `metodeTahap*` dari monolit dengan `MD_TABLE`).
- Action `picklist_metode` dan `picklist_tahap` agar Vue tidak memanggil modul metode/tahap.
- UI `master-pemetaan.vue` + `PemetaanView.vue` (port `PemetaanPane`, filter metode + tabel pemetaan).
- Registrasi RBAC direncanakan di skrip `077_insert_master-data-split_modules.sql` (belum dieksekusi).
