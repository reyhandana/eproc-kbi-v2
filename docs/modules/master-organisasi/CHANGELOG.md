# Changelog: master-organisasi

Format: [Keep a Changelog](https://keepachangelog.com/). Tanggal `YYYY-MM-DD`.

## 2026-10-29 — scope instansi tanpa jabatan aktif

### Changed

- Muat data organisasi/jabatan hanya lewat **`instansi_id`** dari `user_instansi` (picker instansi); tidak lagi memakai `useActorWorkContext` / action `user_jabatan_list`.
- Backend: tenant MD dari `instansi.tenant_id` instansi actor, bukan penempatan jabatan login.
- Bila user punya **≥2** baris `user_instansi`, Select instansi di **header** (sebelah kiri search); satu instansi tanpa dropdown (`useInstansiToolbar`).

## 2026-10-26 — struktur chart-only

### Changed

- Mode **Struktur** hanya menampilkan org chart (tanpa panel jabatan di bawah); kelola jabatan di mode **Daftar** (kartu kepala + baris tetap).

## 2026-10-26 — pohon unit default terbuka

### Changed

- Setelah muat data, seluruh cabang **Unit kerja** default expanded (tetap bisa collapse/expand semua lewat tombol header).

## 2026-10-26 — pencarian unit / jabatan

### Added

- Search bar satu baris (gaya Google): cari unit, jabatan, atau **nama pejabat**; klik hasil membuka unit di pohon, expand path, dan highlight jabatan.

## 2026-10-26 — kode jabatan kepala / non-kepala

### Changed

- Aturan `jabatan_kode`: kepala = kode unit; non-kepala = `{unit}.{4 digit}` (mulai 1000). Dialog form menampilkan prefix unit + suffix; server memvalidasi/mengisi otomatis (`jabatanKode.ts`).
- Maksimal satu jabatan kepala per unit.

## 2026-10-26 — view struktur Vue Flow

### Added

- Mode tampilan **Struktur**: org chart hierarki unit kerja dengan `@vue-flow/core` (komponen lokal `OrgStructureFlow`, `OrgStructureNode`, layout `orgFlowLayout.js`).
- Toggle **Daftar** / **Struktur** di header; klik kotak unit memilih unit + memuat jabatan.
- Panel jabatan diekstrak ke `OrgJabatanPanel.vue` (dipakai kedua mode).
- Tombol expand/collapse semua cabang pada pohon **Unit kerja**; default seluruh cabang collapsed.
- Mode Daftar: kartu Unit kerja dan Jabatan punya scroll vertikal terpisah (mengisi sisa tinggi halaman).

### Changed

- Label tombol header dari **Unit baru** menjadi **Tambah Unit Kerja**.
- SPEC: mode Struktur masuk ruang lingkup UI (bukan lagi “bukan tanggung jawab”).

## 2026-10-25 — layout split seperti stage-pengumuman

### Changed

- Halaman pohon unit + jabatan memakai chrome `pl-page` (breadcrumb, judul `fw_modules`, kartu split, `DataTable` native, aksi ikon + kebab). Dialog unit/jabatan/assign tetap `AppModalDialog`.

## 2026-09-10 — UI selaras master lain

### Changed

- Chrome Card tanpa subtitle; toolbar refresh + Unit baru `size="small"` di kanan.

## 2026-09-10 — Menu Master Data

### Changed

- Menu modul (unit + jabatan) dipindah ke folder **Master Data**.

## 2026-09-10 — Katalog jenjang terpisah

### Changed

- `organisasi_level` / `instansi_level` didokumentasikan sebagai milik `master-level` / `master-level-instansi`.

## 2026-09-08 — Unreleased / v0.1

### Added

- Modul hub: pohon unit kerja (PrimeVue Tree), panel jabatan, dialog assign pejabat.
- Snapshot nama/kode pada `user_jabatan`; sinkron `user_instansi` setelah assign.
- Registrasi RBAC `docs/database/script/092_insert_master-organisasi_module.sql` (eksekusi manual).

### Changed

- (kosong)

### Fixed

- (kosong)

### Removed

- (kosong)
