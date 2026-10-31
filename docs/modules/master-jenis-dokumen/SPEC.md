# SPEC: master-jenis-dokumen

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | — (katalog referensi dokumen; sambungan tahap/modul menyusul) |
| Requirement | FSD-4.4 (jenis dokumen sebagai referensi); PRD §5 master data |

## Tujuan Modul

Modul ini mengelola **katalog jenis dokumen** per instansi (kode, nama, keterangan) dan **flag pemakaian** one-to-many. Kode (`jenis_dokumen_kode`) adalah pengikat ke kelengkapan vendor dan persyaratan tender yang berbentuk berkas. Flag menandai pemakaian: `kelengkapan-vendor`, `persyaratan-tender`, `dokumen-pengadaan`.

**Required mengikuti flag**, bukan jenis dokumen. Contoh: NIB wajib pada flag `persyaratan-tender`.

## Flow

1. Admin membuka modul `master-jenis-dokumen` (`data_list`).
2. Admin melihat daftar jenis dokumen (paginasi, cari nama/keterangan) plus ringkasan flag.
3. Admin menambah/mengubah **satu form**: kriteria, keterangan, dan daftar flag + `required` per flag. Flag memakai AutoComplete (pilih dari kode yang sudah ada, atau ketik nilai baru).
4. Simpan `jenis_dokumen_insert` / `jenis_dokumen_update` menuliskan jenis dan menyinkronkan flag (hapus yang hilang, insert/update sisanya).
5. Flag unik per jenis (`jenis_dokumen_id` + kode flag). Hapus jenis ikut menghapus flag-nya.

### Status / state

Bukan alur berjenjang. Baris aktif selama ada; tidak ada draft/publish.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action |
| `admin-master-data` | CRUD jenis dokumen & flag |
| `admin-sistem` | Akses penuh |

## Requirement yang Dicakup

- FSD-4.4 — jenis dokumen sebagai referensi lampiran (katalog, bukan unggah paket)
- PRD §5 — master data referensi

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi | Isolasi |
|-------|--------|---------|
| `md_jenis_dokumen` | Katalog jenis (kode, nama, keterangan) | `instansi_id` |
| `md_jenis_dokumen_flag` | Flag pemakaian + `required` per flag | `instansi_id` + FK jenis |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `audit_log` | framework | Jejak audit opsional |
| `fw_users` | framework | Audit `created_by` / `updated_by` |

Belum ada FK uuid. Kelengkapan dan persyaratan menyimpan `jenis_dokumen_kode` yang sama di instansi yang sama. Seed: `docs/database/script/471_md_jenis_dokumen_kode_dan_seed.sql`.

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-kelengkapan` | menulis `vendor_requirement_type.jenis_dokumen_kode` | Picklist flag `kelengkapan-vendor` lewat action modul itu |
| `master-persyaratan` | menulis `tender_requirement_type.jenis_dokumen_kode` | Picklist flag `persyaratan-tender` lewat action modul itu |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada. Konsumen nanti baca tabel lewat handler sendiri. |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan jumlah jenis & flag | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `jenis_dokumen_list` | `jenis_dokumen` | `list` | Daftar jenis + ringkasan flag | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `jenis_dokumen_insert` | `jenis_dokumen` | `insert` | Tambah jenis + flag (satu form) | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `jenis_dokumen_update` | `jenis_dokumen` | `update` | Ubah jenis + sinkron flag | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `jenis_dokumen_delete` | `jenis_dokumen` | `delete` | Hapus jenis beserta flag | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `jenis_dokumen_flag_list` | `jenis_dokumen_flag` | `list` | Daftar flag per jenis (API) | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `jenis_dokumen_flag_insert` | `jenis_dokumen_flag` | `insert` | Tambah flag (API) | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `jenis_dokumen_flag_update` | `jenis_dokumen_flag` | `update` | Ubah flag (API) | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `jenis_dokumen_flag_delete` | `jenis_dokumen_flag` | `delete` | Hapus flag (API) | `developer`, `admin-master-data`, `admin-sistem` | 1 |

DDL: `docs/database/script/103_create_md_jenis_dokumen_tables.sql`

Registrasi RBAC: `docs/database/script/104_insert_master-jenis-dokumen_module.sql`

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocMdHelpers`, `eprocTenant`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`
- UI: `EprocMasterPage` (field repeater flag dalam form yang sama)

## Bukan Tanggung Jawab Modul Ini

- Unggah berkas paket/vendor, `md_dokumen_metode` (dokumen per metode pengadaan)
- FK/pemetaan resmi ke `md_tahap` atau `fw_modules` (flag string dulu; sambungan menyusul)
- Mesin tahap di `_shared/paketStages/`
