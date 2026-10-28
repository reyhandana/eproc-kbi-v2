# Changelog: master-instansi

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-29 — Tanpa konteks jabatan aktif

### Changed

- UI: `EprocMasterPage` dengan `require-work-context=false` — tidak memuat `user_jabatan_list` / picker jabatan.
- Backend: scope daftar/CRUD lewat **`tenant_id`** konfigurasi dari `user_instansi` (bukan jabatan aktif).
- Picklist level: katalog `instansi_level` dengan **`instansi_id` NULL**.

## 2026-10-23 — layout list seperti stage-pengumuman

### Changed

- Halaman daftar memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu filter, `DataTable` native, aksi ikon + kebab, pager bernomor) lewat `EprocMasterPage`.

## 2026-09-10 — UI EprocMasterPage

### Changed

- Layout diselaraskan dengan master KBLI (`EprocMasterPage`); tombol `size="small"`.

## 2026-09-10 — Menu Master Data

### Changed

- Menu modul dipindah ke folder **Master Data** (`docs/database/script/100_update_struktur_menu_master_data.sql`).

## 2026-09-10 — Modul katalog terpisah

### Changed

- Kepemilikan `instansi_level` / `organisasi_level` pindah ke `master-level-instansi` dan `master-level`. Modul ini tetap memakai picklist lokal.

## 2026-09-10 — Level instansi (katalog)

### Added

- Select **Level** di form (wajib), katalog Pusat / Regional / Cabang.
- Picklist parent difilter menurut `instansi_level_sort` (induk hanya level di atas).
- Skrip `docs/database/script/095_alter_instansi_level_catalog.sql` — `instansi_id` katalog boleh NULL.

### Changed

- Insert tidak lagi membuat tier dummy "Utama" per instansi.

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul awal: SPEC, handler CRUD instansi, UI list + dialog, picklist level/parent.
- Insert instansi membuat tier default Utama dan jenjang unit default.
- Registrasi RBAC `docs/database/script/091_insert_master-instansi_module.sql` (eksekusi manual).

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
