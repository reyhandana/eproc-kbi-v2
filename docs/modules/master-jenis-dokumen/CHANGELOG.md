# Changelog: master-jenis-dokumen

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-31 — kode pengikat kelengkapan dan persyaratan

### Added

- Kolom `jenis_dokumen_kode` dan seed katalog dari dokumen vendor (NIB, KTP perseorangan) sampai dokumen penawaran dan dokumen proses. Skrip `471_md_jenis_dokumen_kode_dan_seed.sql`.
- Form menampilkan kode. Flag baku: `kelengkapan-vendor`, `persyaratan-tender`, `dokumen-pengadaan`.

### Changed

- Hapus jenis atau ganti kode ditolak bila kode masih dipakai kelengkapan atau persyaratan.

## 2026-10-23 — layout list seperti stage-pengumuman

### Changed

- Halaman daftar memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu filter, `DataTable` native, aksi ikon + kebab, pager bernomor) lewat `EprocMasterPage`.

## 2026-09-10 — Unreleased / v0.3

### Changed

- Flag di form memakai AutoComplete PrimeVue: pilih dari picklist kode yang sudah ada, atau ketik untuk menambah nilai baru.

## 2026-09-10 — Unreleased / v0.2

### Changed

- Form tambah/ubah memuat kriteria, keterangan, dan daftar flag + required dalam satu dialog (bukan child pane terpisah).
- `jenis_dokumen_insert` / `jenis_dokumen_update` menyinkronkan flag; hapus jenis ikut menghapus flag.

## 2026-09-10 — Unreleased / v0.1

### Added

- Modul awal: SPEC, DDL `md_jenis_dokumen` + `md_jenis_dokumen_flag`, registrasi RBAC, handler, UI list + child flag.
- Flag one-to-many per jenis; `required` menempel di flag (bukan di jenis dokumen).
