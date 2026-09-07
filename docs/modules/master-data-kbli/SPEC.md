# SPEC: master-data-kbli

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-09-08-split-master-data-modules.md` |
| Requirement | FSD-4.1; PRD §2, §5 (master KBLI); pecahan dari `master-data` |

## Tujuan Modul

Modul ini mengelola **KBLI** per tenant (kode, nama, induk opsional hierarki). Pecahan monolit `master-data`.

## Flow

1. Admin membuka modul `master-data-kbli` (`data_list`).
2. Admin melihat daftar KBLI tenant (paginasi, pencarian kode/nama).
3. Admin menambah/mengubah KBLI — opsional memilih **induk** dari daftar KBLI modul yang sama (`kbli_list`).
4. Ubah ditolak bila `kbli_induk_id` = `kbli_id` sendiri (`SELF_PARENT`).
5. Hapus ditolak bila punya anak KBLI atau dirujuk `vendor` / `usulan`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action |
| `admin-master-data` | CRUD KBLI |
| `admin-sistem` | Akses penuh |

## Tabel DB

### Ditulis

| Tabel (`MD_TABLE`) | Fungsi | Isolasi |
|--------------------|--------|---------|
| `md_kbli` | Katalog KBLI hierarkis | `tenant_id` |

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `md_kbli` (self) | modul ini | Picklist induk + join nama induk |
| `vendor`, `usulan` | transaksi | Cek rujukan hapus |
| `audit_log` | framework | Audit opsional |

## Hubungan Modul Lain

Picklist induk memakai `kbli_list` di modul yang sama — bukan modul lain.

## Method Luar (Action Proxy)

Tidak ada (induk = `kbli_list` lokal).

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan jumlah KBLI | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `kbli_list` | `kbli` | `list` | Daftar KBLI (+ picklist induk) | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `kbli_insert` | `kbli` | `insert` | Tambah KBLI | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `kbli_update` | `kbli` | `update` | Ubah KBLI | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `kbli_delete` | `kbli` | `delete` | Hapus KBLI | `developer`, `admin-master-data`, `admin-sistem` | 1 |

Registrasi RBAC: `docs/database/script/077_insert_master-data-split_modules.sql` (eksekusi manual).

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocMdHelpers`, `eprocTenant`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`
- UI: `EprocMasterPage`

## Bukan Tanggung Jawab Modul Ini

- Jenis pengadaan, metode, tahap, profil evaluasi, vendor CRUD
