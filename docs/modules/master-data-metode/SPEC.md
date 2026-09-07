# SPEC: master-data-metode

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-09-08-split-master-data-modules.md` |
| Requirement | FSD-4.1; PRD §2, §5 (master metode); pecahan dari `master-data` |

## Tujuan Modul

Modul ini mengelola **metode pengadaan** per tenant (kode, nama, urutan, deskripsi, profil evaluasi default) dan **dokumen template** wajib/opsional per metode. Merupakan pecahan dari monolit `master-data` agar Admin Master Data dapat mengelola katalog metode tanpa membuka tab master lain.

## Flow

1. Admin membuka modul `master-data-metode` (`data_list`).
2. Admin melihat daftar metode pengadaan tenant (paginasi, pencarian kode/nama/deskripsi).
3. Admin menambah/mengubah metode — opsional memilih **profil evaluasi default** dari picklist lokal (`picklist_evaluasi_metode`; profil `nonaktif` tidak ditawarkan).
4. Admin membuka dialog **Dokumen metode** dari baris metode untuk CRUD daftar dokumen wajib/opsional.
5. Penghapusan metode ditolak bila masih dirujuk pemetaan tahap, dokumen, usulan, atau paket.

### Status / state

Bukan alur dokumen berjenjang. Metode aktif selama baris ada; profil default mengikuti status `evaluasi_metode` (profil `nonaktif` tidak boleh dipilih sebagai default baru).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib development) |
| `admin-master-data` | Aktor utama: CRUD metode & dokumen metode |
| `admin-sistem` | Akses penuh (konfigurasi metode/tahap) |

## Requirement yang Dicakup

- FSD-4.1 — master metode pengadaan per tenant
- PRD §2 — method engine sebagai data konfigurasi
- PRD §5 — master metode & dokumen per metode
- Plan split master-data Task 6

## Tabel DB

### Ditulis (milik modul ini)

| Tabel (`MD_TABLE`) | Fungsi | Isolasi |
|--------------------|--------|---------|
| `md_metode` | Metode pengadaan + default profil evaluasi | `tenant_id` |
| `md_dokumen_metode` | Daftar dokumen template/syarat per metode | `tenant_id` |

### Dibaca (milik modul lain / shared)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `md_evaluasi_metode` | `master-data-profil-evaluasi` | FK default profil + picklist form |
| `md_metode_tahap` | `master-data-pemetaan` | Cek rujukan sebelum hapus metode |
| `usulan`, `paket` | modul transaksi | Cek rujukan sebelum hapus metode |
| `audit_log` | framework | Jejak audit opsional |
| `fw_users` | framework | Audit `created_by` / `updated_by` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-data-profil-evaluasi` | baca `md_evaluasi_metode` | Knex join/picklist di handler ini — **bukan** panggil handler mereka |
| `master-data-pemetaan` | baca `md_metode` | Modul pemetaan query tabel yang sama |
| `usulan`, `paket` | baca `md_metode` | Handler transaksi query sendiri |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| `picklist_evaluasi_metode` | Form default profil di modul ini | Daftar profil evaluasi tenant (exclude `nonaktif`) |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan jumlah metode & dokumen | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `metode_list` | `metode` | `list` | Daftar metode pengadaan | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `metode_insert` | `metode` | `insert` | Tambah metode | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `metode_update` | `metode` | `update` | Ubah metode | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `metode_delete` | `metode` | `delete` | Hapus metode | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `dokumen_metode_list` | `dokumen_metode` | `list` | Daftar dokumen per metode | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `dokumen_metode_insert` | `dokumen_metode` | `insert` | Tambah dokumen metode | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `dokumen_metode_update` | `dokumen_metode` | `update` | Ubah dokumen metode | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `dokumen_metode_delete` | `dokumen_metode` | `delete` | Hapus dokumen metode | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `picklist_evaluasi_metode` | `picklist` | `evaluasi_metode` | Picklist profil untuk default metode | `developer`, `admin-master-data`, `admin-sistem` | 0 |

Registrasi RBAC: `docs/database/script/077_insert_master-data-split_modules.sql` (eksekusi manual).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak ada |

## Dependensi Helper `_shared`

- `eprocMdHelpers` — `MD_TABLE`, `MASTER_DATA_MSG`, validasi profil default, parse UUID/boolean
- `eprocTenant` — `resolveTenantId`
- `eprocAudit` — `writeAudit`
- `fwModuleHelpers` — `listResponse`, `parsePageLimit`, `applyKeywordIlike`
- `fwUserFacingErrors` — `errValidate`
- UI: `EprocMasterPage`, `EprocMasterChildPane`

## Bukan Tanggung Jawab Modul Ini

- Katalog tahap, pemetaan metode–tahap, jenis pengadaan, KBLI
- CRUD profil evaluasi & komponen (`master-data-profil-evaluasi`)
- Katalog formula evaluasi & tipe ronde bidding
- Orkestrasi paket / runtime bidding
