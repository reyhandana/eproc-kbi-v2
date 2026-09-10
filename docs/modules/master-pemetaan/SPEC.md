# SPEC: master-pemetaan

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-09-08-split-master-data-modules.md` |
| Requirement | FSD-4.1; PRD §2, §5 (pemetaan metode–tahap); pecahan dari `master-data` |

## Tujuan Modul

Modul ini mengelola **pemetaan metode pengadaan ke tahap katalog** per tenant: urutan tahap dalam metode, apakah tahap **default** (ikut otomatis saat buat pengadaan), kewajiban dilalui, dan apakah tahap tampil ke vendor. Merupakan pecahan dari monolit `master-data` agar Admin Master Data dapat mengatur alur tahap per metode tanpa membuka modul metode/tahap terpisah.

## Flow

1. Admin membuka modul `master-pemetaan` (`data_list` / `picklist_metode`).
2. Admin melihat **daftar metode** di kolom kiri (pola Card seperti `master-metode`); klik satu metode.
3. Kolom kanan menampilkan **tahap** yang terpetakan ke metode itu (urutan, **default**, wajib, tampil vendor).
4. Admin menambah/mengubah/menghapus pemetaan tahap untuk metode terpilih.
5. Saat Tim Pengadaan membentuk paket (`paket_insert`), hanya tahap dengan **default = Ya** yang di-materialisasi ke `paket_tahap`. Tahap non-default tetap di katalog pemetaan tetapi tidak muncul otomatis.

### Status / state

Bukan alur dokumen berjenjang. Baris pemetaan aktif selama ada; kombinasi metode+tahap unik per tenant (constraint DB). **Default** ≠ **wajib**: default mengontrol kemunculan awal; wajib mengontrol apakah tahap harus dilalui (tidak boleh di-skip).

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib development) |
| `admin-master-data` | Aktor utama: CRUD pemetaan |
| `admin-sistem` | Akses penuh (konfigurasi metode/tahap) |

## Requirement yang Dicakup

- FSD-4.1 — pemetaan tahap per metode pengadaan
- PRD §2 — method engine (urutan & kewajiban tahap)
- PRD §5 — master pemetaan metode–tahap
- Plan split master-data Task 8

## Tabel DB

### Ditulis (milik modul ini)

| Tabel (`MD_TABLE`) | Fungsi | Isolasi |
|--------------------|--------|---------|
| `md_metode_tahap` | Urutan tahap per metode; flag default / wajib / tampil vendor | `tenant_id` |

### Dibaca (milik modul lain / shared)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `md_metode` | `master-metode` | FK pemetaan + picklist/filter |
| `md_tahap` | `master-tahap` | FK pemetaan + picklist form |
| `audit_log` | framework | Jejak audit opsional |
| `fw_users` | framework | Audit `created_by` / `updated_by` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-metode` | baca `md_metode` | Knex join/picklist di handler ini |
| `master-tahap` | baca `md_tahap` | Knex join/picklist di handler ini |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| `picklist_metode` | Panel kiri + form | Daftar metode tenant + `tahap_count` |
| `picklist_tahap` | Form pemetaan | Daftar tahap katalog global |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan jumlah pemetaan | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `metode_tahap_list` | `metode_tahap` | `list` | Daftar pemetaan (filter metode, keyword) | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `metode_tahap_insert` | `metode_tahap` | `insert` | Tambah pemetaan | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `metode_tahap_update` | `metode_tahap` | `update` | Ubah pemetaan | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `metode_tahap_delete` | `metode_tahap` | `delete` | Hapus pemetaan | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `picklist_metode` | `picklist` | `metode` | Picklist metode untuk UI | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `picklist_tahap` | `picklist` | `tahap` | Picklist tahap untuk UI | `developer`, `admin-master-data`, `admin-sistem` | 0 |

Registrasi RBAC: `docs/database/script/077_insert_master-data-split_modules.sql` (eksekusi manual).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak ada |

## Dependensi Helper `_shared`

- `eprocMdHelpers` — `MD_TABLE`, `MASTER_DATA_MSG`, parse UUID/boolean
- `eprocTenant` — `resolveTenantId`
- `eprocAudit` — `writeAudit`
- `fwModuleHelpers` — `listResponse`, `parsePageLimit`, `applyKeywordIlike`
- `fwUserFacingErrors` — `errValidate`
- UI: `PemetaanView` (layout 2 kolom metode | tahap), Card seperti `master-metode`

## Bukan Tanggung Jawab Modul Ini

- CRUD metode pengadaan & dokumen (`master-metode`)
- CRUD tahap katalog & kriteria (`master-tahap`)
- Profil evaluasi, jenis pengadaan, KBLI
- Orkestrasi paket / runtime bidding
