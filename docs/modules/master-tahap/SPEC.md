# SPEC: master-tahap

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-09-08-split-master-data-modules.md` |
| Requirement | FSD-4.1; PRD §2, §5 (master tahap); pecahan dari `master-data` |

## Tujuan Modul

Modul ini mengelola **katalog tahap pengadaan** (global, tanpa `tenant_id`) dan **kriteria evaluasi** per tahap (scoped tenant). Merupakan pecahan dari monolit `master-data` agar Admin Master Data dapat mengelola tahap & kriteria tanpa membuka tab master lain.

**Katalog kanonik (setelah skrip 268):** `pengumuman` · `kualifikasi` · `aanwijzing` · `beauty_contest` · `bidding` · `evaluasi` · `klarifikasi_negosiasi` · `reverse_auction` · `penetapan_pemenang` · `masa_sanggah` · `kontrak`.

## Flow

1. Admin membuka modul `master-tahap` (`data_list`).
2. Admin melihat daftar tahap katalog global (paginasi, pencarian kode/nama), diurutkan **`tahap_urutan`** lalu nama; kolom **Urutan** + **Default hari**.
3. Admin menambah/mengubah tahap — kode, nama, **urutan**, opsional **default_day** (hari, patokan SLA). Kategori & tautan modul tidak diisi dari UI (insert: kategori default `Konfigurabel`; update mempertahankan nilai lama / tautan `md_tahap_module`).
4. Admin membuka dialog **Kriteria evaluasi tahap** dari baris tahap untuk CRUD kriteria tenant.
5. Penghapusan tahap ditolak bila masih dirujuk pemetaan metode–tahap, kriteria evaluasi, atau `paket_tahap`. Tautan `md_tahap_module` ikut terhapus (CASCADE).

### Status / state

Tahap katalog global; kriteria evaluasi per tenant. Tidak ada status draft/aktif pada tahap.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib development) |
| `admin-master-data` | Aktor utama: CRUD tahap & kriteria evaluasi |
| `admin-sistem` | Akses penuh (konfigurasi metode/tahap) |

## Requirement yang Dicakup

- FSD-4.1 — master tahap katalog & kriteria evaluasi
- PRD §2 — method engine (tahap sebagai building block)
- PRD §5 — master tahap
- Plan split master-data Task 7

## Tabel DB

### Ditulis (milik modul ini)

| Tabel (`MD_TABLE`) | Fungsi | Isolasi |
|--------------------|--------|---------|
| `md_tahap` | Katalog tahap pengadaan (+ `tahap_urutan` tampilan, `default_day` SLA) | **Global** (tanpa `tenant_id`) |
| `md_tahap_module` | Relasi N:N tahap ↔ `fw_modules.module_id` | **Global** |
| `md_kriteria_evaluasi` | Kriteria evaluasi per tahap | `tenant_id` |

### Dibaca (milik modul lain / shared)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `md_metode_tahap` | `master-pemetaan` | Cek rujukan sebelum hapus tahap |
| `paket_tahap` | modul paket | Cek rujukan sebelum hapus tahap |
| `fw_modules` | framework | Picklist + FK `md_tahap_module.module_id` |
| `audit_log` | framework | Jejak audit opsional |
| `fw_users` | framework | Audit `created_by` / `updated_by` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-pemetaan` | baca `md_tahap` | Modul pemetaan query tabel yang sama |
| `paket` | baca `md_tahap` | Orkestrasi paket via `paket_tahap` |
| `master-metode` | — | Tidak ada ketergantungan langsung |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada picklist eksternal di modul ini |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan jumlah tahap & kriteria | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `tahap_list` | `tahap` | `list` | Daftar tahap katalog | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `tahap_insert` | `tahap` | `insert` | Tambah tahap | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `tahap_update` | `tahap` | `update` | Ubah tahap | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `tahap_delete` | `tahap` | `delete` | Hapus tahap | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `picklist_fw_modules` | `picklist` | `fw_modules` | Picklist modul aktif untuk tautan tahap | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `kriteria_evaluasi_list` | `kriteria_evaluasi` | `list` | Daftar kriteria per tahap | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `kriteria_evaluasi_insert` | `kriteria_evaluasi` | `insert` | Tambah kriteria | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `kriteria_evaluasi_update` | `kriteria_evaluasi` | `update` | Ubah kriteria | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `kriteria_evaluasi_delete` | `kriteria_evaluasi` | `delete` | Hapus kriteria | `developer`, `admin-master-data`, `admin-sistem` | 1 |

Registrasi RBAC: `docs/database/script/077_insert_master-data-split_modules.sql` + `078_create_md_tahap_module.sql` (eksekusi manual).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak ada |

## Dependensi Helper `_shared`

- `eprocMdHelpers` — `MD_TABLE`, `MASTER_DATA_MSG`, `TAHAP_KATEGORI`, `parseOptionalBobot`, `parseModuleIds`
- `eprocTenant` — `resolveTenantId` (kriteria & audit)
- `eprocAudit` — `writeAudit`
- `fwModuleHelpers` — `listResponse`, `parsePageLimit`, `applyKeywordIlike`
- `fwUserFacingErrors` — `errValidate`
- UI: `EprocMasterPage`, `EprocMasterChildPane`

## Bukan Tanggung Jawab Modul Ini

- Metode pengadaan, dokumen metode (`master-metode`)
- Pemetaan metode–tahap (`master-pemetaan`)
- Profil evaluasi & komponen (`master-profil-evaluasi`)
- Orkestrasi paket / runtime bidding
