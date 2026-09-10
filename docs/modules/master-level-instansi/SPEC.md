# SPEC: master-level-instansi

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Port struktur organisasi eoffice-asei (V1) |
| Requirement | FSD-8.3, PRD §5 (struktur organisasi) |

## Tujuan Modul

Mengelola **katalog level instansi** per tenant (`instansi_level`, `instansi_id` NULL): nama, keterangan, dan urutan (`instansi_level_sort`). Port dari eoffice `MasterLevelInstansi` (`str_level_instansi`). Urutan dipakai `master-instansi` untuk membatasi induk (hanya level dengan sort lebih kecil).

## Flow

1. Admin membuka daftar katalog (`data_list`) — baris tenant tanpa pemilik instansi.
2. Admin menambah level (nama wajib, sort wajib, unik per tenant).
3. Admin mengubah nama / keterangan / sort.
4. Hapus ditolak bila masih dipakai instansi atau masih ada jenjang unit (`organisasi_level`).

### Status / state

Katalog aktif selama baris ada. Tidak ada workflow approval.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `admin-master-data` | CRUD katalog |
| `admin-sistem` | CRUD katalog |

## Requirement yang Dicakup

- FSD-8.3 — struktur organisasi berhierarki (tier instansi)
- PRD §5 — identitas organisasi

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `instansi_level` | Katalog tier (Pusat / Regional / Cabang, dll.) |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `instansi` | `master-instansi` | Cegah hapus jika masih dipakai |
| `organisasi_level` | `master-level` | Cegah hapus jika masih ada jenjang |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-instansi` | baca `instansi` | Knex saat hapus |
| `master-level` | baca `organisasi_level` | Knex saat hapus; picklist level instansi lewat action sendiri |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada. Modul lain baca tabel `instansi_level` / picklist di handler sendiri |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar katalog | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `data_insert` | `data` | `insert` | Tambah level | sama | 1 |
| `data_update` | `data` | `update` | Ubah level | sama | 1 |
| `data_delete` | `data` | `delete` | Hapus level | sama | 1 |

Registrasi: `docs/database/script/098_insert_master-level-instansi_module.sql`.

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocTenant`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`, `eprocStruktur`

## Bukan Tanggung Jawab Modul Ini

- CRUD instansi — `master-instansi`
- Jenjang unit (Direksi / Bagian / …) — `master-level`
- Unit kerja / jabatan — `master-organisasi`
