# SPEC: master-data-jenis-pengadaan

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-09-08-split-master-data-modules.md` |
| Requirement | FSD-4.1; PRD §2, §5 (master jenis pengadaan); pecahan dari `master-data` |

## Tujuan Modul

Modul ini mengelola **jenis pengadaan** per tenant (nama, profil evaluasi default opsional). Pecahan monolit `master-data` agar Admin Master Data mengelola katalog jenis tanpa tab master lain.

## Flow

1. Admin membuka modul `master-data-jenis-pengadaan` (`data_list`).
2. Admin melihat daftar jenis pengadaan tenant (paginasi, pencarian nama/profil default).
3. Admin menambah/mengubah jenis — opsional memilih **profil evaluasi default** (`picklist_evaluasi_metode`; profil `nonaktif` tidak ditawarkan).
4. Penghapusan ditolak bila masih dirujuk `usulan` atau `paket`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action |
| `admin-master-data` | CRUD jenis pengadaan |
| `admin-sistem` | Akses penuh |

## Tabel DB

### Ditulis

| Tabel (`MD_TABLE`) | Fungsi | Isolasi |
|--------------------|--------|---------|
| `md_jenis_pengadaan` | Katalog jenis pengadaan + default profil | `tenant_id` |

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `md_evaluasi_metode` | `master-data-profil-evaluasi` | FK default + picklist |
| `usulan`, `paket` | transaksi | Cek rujukan hapus |
| `audit_log` | framework | Audit opsional |

## Hubungan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-data-profil-evaluasi` | baca `md_evaluasi_metode` | Knex join/picklist di handler ini |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| `picklist_evaluasi_metode` | Form default profil | Profil tenant (exclude `nonaktif`) |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan jumlah jenis | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `jenis_pengadaan_list` | `jenis_pengadaan` | `list` | Daftar jenis pengadaan | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `jenis_pengadaan_insert` | `jenis_pengadaan` | `insert` | Tambah jenis | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `jenis_pengadaan_update` | `jenis_pengadaan` | `update` | Ubah jenis | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `jenis_pengadaan_delete` | `jenis_pengadaan` | `delete` | Hapus jenis | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `picklist_evaluasi_metode` | `picklist` | `evaluasi_metode` | Picklist profil default | `developer`, `admin-master-data`, `admin-sistem` | 0 |

Registrasi RBAC: `docs/database/script/077_insert_master-data-split_modules.sql` (eksekusi manual).

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocMdHelpers`, `eprocTenant`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`
- UI: `EprocMasterPage`

## Bukan Tanggung Jawab Modul Ini

- Metode, tahap, pemetaan, KBLI, profil evaluasi (CRUD), formula, bidding
