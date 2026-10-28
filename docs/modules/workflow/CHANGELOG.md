# Changelog: workflow

## 2026-10-28

### Changed

- Tenant katalog dan picklist jabatan/unit memakai helper actor `eprocStruktur` (instansi jabatan login), bukan `fw_users.meta` atau seluruh tenant.

### Added

- Seed `380_seed_workflow_vendor_onboarding.sql`: `VENDOR_ONBOARDING_VERIFICATION` sekuensial (adaptasi §13.2 tanpa PARALLEL_FORK) ke unit Grahatama `1.04.03.02` / `1.04.04.02` / Divisi Pengadaan; `module_key` = `VENDOR_MANAGEMENT`.
- Modul terpisah `workflow-view` (baca) dan `workflow-edit` (ubah langkah/jalur); skrip `381_insert_workflow_view_edit_modules.sql`.

### Changed

- Katalog hanya daftar + ubah meta; rancangan dibuka di tab view/edit (bukan modal).
- Katalog memakai grid kartu (bukan tabel); filter modul/status/cari dihilangkan.
- Tidak ada tambah/salin katalog di UI: `workflow_key` hard-coded di modul bisnis; `definition.insert` / `definition.copy` ditolak.
- Service admin dipindah ke `_shared/eprocWorkflowAdminService` (+ helpers / flow layout / komponen kanvas).

## 2026-10-27

### Fixed

- Salin draf / simpan ad-hoc: array JS ke kolom JSONB tidak lagi dikirim sebagai array Postgres (`invalid input syntax for type json`).

### Changed

- Katalog tetap halaman daftar. Rancangan langkah/jalur dibuka di modal; form katalog, langkah, dan jalur memakai `AppFormDialog`.
- Tampilan rancangan memakai Vue Flow bentuk C terbalik (baris atas kiri→kanan, baris bawah kanan→kiri) agar kanvas lebih besar.

### Added

- Seed PR `379_seed_workflow_purchase_request.sql`: `PURCHASE_REQUEST_APPROVAL` mengikuti dokumen §13.1, dipetakan ke jenjang Grahatama (Unit → Divisi → Direktorat; verifikasi 1.04.02.03).
- Admin WME Fase 1: katalog `workflow_definitions`, editor langkah/jalur, resolver, routing, ad-hoc dasar, draf, dan publikasi.
- Handler menulis ke `workflow_*` (skrip 371); action RBAC baru di 373.

### Removed

- CRUD `md_alur` / langkah Level-Jabatan (desain `master-alur-sistem`).
- Komponen `AlurSistemView`, `AlurFormDialog`, `LevelFormDialog`, dan `alur-helpers`.
