# Changelog: master-alur-sistem

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-25 — layout split seperti stage-pengumuman

### Changed

- Halaman daftar alur + langkah memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu filter, split `DataTable` native, aksi ikon + kebab, pager bernomor). Dialog alur/langkah tetap `AppModalDialog`.

## 2026-09-29 — seed alur RUP

### Added
- Data dummy alur flag `plan` (`123_seed_dummy_alur_plan.sql`): RUP Pusat < Rp 500 jt, RUP Pusat ≥ Rp 500 jt, RUP Cabang Surabaya.

## 2026-09-29 — integrasi approval

### Added
- Rentang nilai alur (`alur_nilai_min`/`alur_nilai_max`, skrip `119_alter_approval_alur_link.sql`) + validasi min<max dan cegah tabrakan rentang per flag+instansi.
- Form alur: isian nilai minimum/maksimum; daftar menampilkan rentang; peringatan langkah Pilihan / aksi Ulangi.
- Saran flag menyertakan tipe dokumen approval (`request`, `prinsip`, `anggaran`, `bast`, `negosiasi_ba`).

### Changed
- Alur dibaca `eprocApproval` (sumber utama, `approval_matrix` fallback).

## 2026-09-29 — modul baru

### Added

- Modul `master-alur-sistem` (port dari `MasterAlurSistem` PHP): CRUD alur, CRUD langkah, ubah urutan, salin alur, alur bawaan per jenis dokumen.
- Tabel `md_alur`, `md_alur_level`, `md_alur_jenis_dokumen` (`docs/database/script/117_create_md_alur_tables.sql`).
- Registrasi modul + RBAC (`118_insert_master-alur-sistem_module.sql`, menu Master Data sort 133).
- `MD_TABLE`: `alur`, `alurLevel`, `alurJenisDokumen`.
- Tes helper `alur-helpers.test.ts` (validasi langkah, flag, urutan) dan glob tes API.
