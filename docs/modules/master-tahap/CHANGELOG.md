# Changelog: master-tahap

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-23 — remap katalog tahap (268)

### Changed
- Katalog dipadatkan: `undangan`→`pengumuman`; `prakualifikasi`+`pascakualifikasi`→`kualifikasi`; `penawaran_harga`+`e_bidding`→`bidding`.
- Dihapus dari katalog: koreksi aritmatik, assign PIC, PO/SPK, agreement, kick-off, BAST, FPPMKL, MPV (data kontrak domain tetap di modul `kontrak`).
- Skrip `268_remap_md_tahap_katalog.sql` juga merelokasi `paket_tahap` / `md_metode_tahap` paket berjalan.

## 2026-10-23 — urutan katalog (`tahap_urutan`)

### Added
- Kolom `md_tahap.tahap_urutan` + skrip `267_alter_md_tahap_urutan.sql` (backfill alur tipikal).
- UI: kolom/field **Urutan**; daftar diurutkan urutan → nama (bukan alfabet kode).

## 2026-10-23 — layout list seperti stage-pengumuman

### Changed

- Halaman daftar memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu filter, `DataTable` native, aksi ikon + kebab, pager bernomor) lewat `EprocMasterPage`.

## 2026-10-23 — nama tahap Bidding

### Changed
- Katalog `md_tahap`: `penawaran_harga` berganti nama dari Pemasukan Surat Penawaran Harga (SPH) menjadi **Bidding** (skrip `261_rename_tahap_pemasukan_sph_to_bidding.sql`). Kode tahap tidak berubah.

## 2026-09-10 — list tanpa kategori/modul

### Changed

- Kolom daftar **Kategori** dan **Modul terkait** disembunyikan.
- Form tahap juga tanpa field kategori & modul terkait (kategori default `Konfigurabel` saat insert; tautan modul tidak diubah dari UI).

## 2026-09-10 — default_day (SLA)

### Added

- Kolom `default_day` pada `md_tahap`: patokan lama pelaksanaan tahap (hari) untuk acuan SLA.
- Skrip `107_alter_md_tahap_default_day.sql`.
- UI: kolom **Default hari** + field form **Default hari (SLA)**.

## 2026-09-10 — Rename module_id

### Changed

- module_id / folder diganti dari `master-data-*` menjadi `master-*` (selaras konvensi master lain). Skrip DB: `105_rename_master-data_to_master.sql`.

## 2026-09-08 — Unreleased / v0.2

### Added

- Relasi N:N tahap–modul (`md_tahap_module`) + picklist `fw_modules` di form tahap (MultiSelect).
- Skrip `078_create_md_tahap_module.sql` (DDL + RBAC `picklist_fw_modules`).

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler `master-tahap.ts` (port tahap & kriteria_evaluasi dari monolit dengan `MD_TABLE`).
- Tahap katalog global (`getGlobalRow`); kriteria evaluasi scoped tenant.
- UI `master-tahap.vue` memakai `EprocMasterPage` + child pane kriteria evaluasi.
- Registrasi RBAC direncanakan di skrip `077_insert_master-data-split_modules.sql` (belum dieksekusi).
