# SPEC: master-level

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Port struktur organisasi eoffice-asei (V1) |
| Requirement | FSD-8.3, PRD §5 (struktur organisasi berhierarki) |

## Tujuan Modul

Mengelola **jenjang unit kerja** (`organisasi_level`) per **level instansi**: nama jenjang, nama jabatan pada jenjang itu, dan urutan (`organisasi_level_sort`). Port dari eoffice `MasterLevelStruktur` (`str_level`). Daftar difilter oleh level instansi terpilih (Pusat / Regional / Cabang). Urutan dipakai `master-organisasi` sebagai `level_sort` unit/jabatan.

## Flow

1. Admin memilih level instansi di toolbar.
2. Admin melihat jenjang untuk tier itu (`data_list`).
3. Admin menambah jenjang (nama + urutan wajib; urutan unik per level instansi).
4. Admin mengubah nama / nama jabatan / urutan.
5. Hapus ditolak bila masih ada unit kerja dengan `level_sort` yang sama pada instansi bertier itu.

### Status / state

Jenjang aktif selama baris ada. Tidak ada workflow approval.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `admin-master-data` | CRUD jenjang |
| `admin-sistem` | CRUD jenjang |

## Requirement yang Dicakup

- FSD-8.3 — hierarki unit (Direksi → Direktorat → Bagian → Subbagian)
- PRD §5 — struktur organisasi

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `organisasi_level` | Jenjang unit per `instansi_level_id` |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `instansi_level` | `master-level-instansi` | Filter + picklist toolbar |
| `instansi` | `master-instansi` | Cegah hapus jika unit masih memakai sort |
| `organisasi` | `master-organisasi` | Cegah hapus jika unit masih memakai sort |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-level-instansi` | baca `instansi_level` | Knex picklist di handler ini |
| `master-organisasi` | baca `organisasi` | Knex saat hapus |

Tidak boleh: `module('master-level-instansi', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada. Picklist jenjang tetap di `master-organisasi` (`picklist_level`) |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar jenjang per level instansi | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `data_insert` | `data` | `insert` | Tambah jenjang | sama | 1 |
| `data_update` | `data` | `update` | Ubah jenjang | sama | 1 |
| `data_delete` | `data` | `delete` | Hapus jenjang | sama | 1 |
| `picklist_level_instansi` | `picklist` | `level_instansi` | Katalog tier untuk filter | sama | 0 |

Registrasi: `docs/database/script/099_insert_master-level_module.sql`.

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocTenant`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`, `eprocStruktur`

## Bukan Tanggung Jawab Modul Ini

- Katalog Pusat/Regional/Cabang — `master-level-instansi`
- CRUD instansi — `master-instansi`
- Tree unit / jabatan — `master-organisasi`
