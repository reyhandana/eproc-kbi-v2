# SPEC: master-jenis-kontrak

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-09-10-master-jenis-kontrak.md` |
| Requirement | PRD §5 master data; desain `docs/superpowers/specs/2026-09-10-master-jenis-kontrak-design.md` |

## Tujuan Modul

Modul ini mengelola **katalog jenis kontrak** per tenant (kode, nama) beserta **flag sistem** `is_boq`, `is_milestone`, `is_kpi`, `is_po_turunan` (nilai `0`/`1`). Katalog dipakai picklist di `usulan-edit` dan `rencana` (simpan kode ke kolom VARCHAR transaksi).

## Flow

1. Admin membuka modul `master-jenis-kontrak` (`data_list`).
2. Admin melihat daftar jenis (paginasi, cari kode/nama) plus flag 0/1.
3. Admin menambah/mengubah kode, nama, dan empat flag.
4. Hapus ditolak bila kode (atau label legacy) masih ada di `usulan_detail.usulan_jenis_kontrak` atau `rencana_item.rencana_item_jenis_kontrak`.

### Status / state

Bukan alur berjenjang. Baris aktif selama ada.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action |
| `admin-master-data` | CRUD jenis kontrak |
| `admin-sistem` | Akses penuh |

## Requirement yang Dicakup

- PRD §5 — master data referensi
- Desain 2026-09-10 — flag 0/1; tanpa `metode_harga` / `metode_pembayaran`

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `md_jenis_kontrak` | Katalog jenis + flag BOQ/milestone/KPI/PO turunan | `tenant_id` |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `usulan_detail` | usulan | Cek rujukan hapus (teks kode) |
| `rencana_item` | rencana | Cek rujukan hapus (teks kode) |
| `audit_log` | framework | Jejak audit opsional |
| `fw_users` | framework | Audit `created_by` / `updated_by` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `usulan-edit` | baca `md_jenis_kontrak` | Action picklist di handler usulan-edit (Knex) |
| `rencana` | baca `md_jenis_kontrak` | Action picklist di handler rencana (Knex) |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada. Konsumen baca tabel lewat handler sendiri. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar jenis kontrak | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `data_insert` | `data` | `insert` | Tambah jenis | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `data_update` | `data` | `update` | Ubah jenis | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `data_delete` | `data` | `delete` | Hapus jenis | `developer`, `admin-master-data`, `admin-sistem` | 1 |

DDL: `docs/database/script/109_create_md_jenis_kontrak_tables.sql`

Registrasi RBAC: `docs/database/script/110_insert_master-jenis-kontrak_module.sql`

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocMdHelpers`, `eprocTenant`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`
- UI: `EprocMasterPage`

## Bukan Tanggung Jawab Modul Ini

- FK UUID di `usulan_detail` / `rencana_item`
- Migrasi massal teks lama → kode
- Mesin paket/tahap yang memakai flag runtime (hanya katalog + expose di picklist konsumen)
