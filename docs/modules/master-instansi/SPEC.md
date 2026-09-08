# SPEC: master-instansi

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Port struktur organisasi eoffice-asei (V1) |
| Requirement | FSD-8.3, PRD §5 (user/grup/jabatan, struktur organisasi), BRD identitas organisasi |

## Tujuan Modul

Mengelola **instansi** (badan/entitas hukum) per tenant: kode, nama, singkat, alamat, parent, dan tier (`instansi_level`). Instansi adalah akar hierarki unit kerja (`organisasi`) dan jabatan.

## Flow

1. Admin membuka modul (`data_list`) — daftar instansi tenant (pencarian kode/nama).
2. Admin menambah instansi — sistem membuat tier default **Utama** (`instansi_level`) dan jenjang unit default **Unit** (`organisasi_level`).
3. Admin mengubah data instansi (kode unik per tenant; parent tidak boleh diri sendiri).
4. Hapus ditolak bila masih ada unit, user-instansi, anak instansi, atau level.

### Status / state

Instansi aktif selama baris ada. Tidak ada workflow approval.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh (wajib) |
| `admin-master-data` | CRUD instansi |
| `admin-sistem` | CRUD instansi |

## Requirement yang Dicakup

- FSD-8.3 — struktur organisasi berhierarki
- PRD §5 — manajemen user & akses (instansi sebagai akar)
- BRD — identitas organisasi

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `instansi` | Master instansi |
| `instansi_level` | Tier instansi (dibuat default saat insert) |
| `organisasi_level` | Jenjang unit default saat insert instansi |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `organisasi` | `master-organisasi` | Cegah hapus jika masih ada unit |
| `user_instansi` | `master-user-instansi` | Cegah hapus jika masih dipakai user |
| `fw_users` | framework | Audit `created_by` / `updated_by` |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-organisasi` | baca tabel `organisasi` | Knex dari handler ini saat hapus |
| `master-user-instansi` | baca `user_instansi` | Knex saat hapus |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| — | — | Tidak ada. Modul lain baca tabel `instansi` / pakai `_shared/eprocStruktur` |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar instansi | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `data_insert` | `data` | `insert` | Tambah instansi | sama | 1 |
| `data_update` | `data` | `update` | Ubah instansi | sama | 1 |
| `data_delete` | `data` | `delete` | Hapus instansi | sama | 1 |
| `picklist_level_instansi` | `picklist` | `level_instansi` | Picklist tier | sama | 0 |
| `picklist_parent` | `picklist` | `parent` | Picklist parent instansi | sama | 0 |

Registrasi: `docs/database/script/091_insert_master-instansi_module.sql` (eksekusi manual).

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocTenant`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`

## Bukan Tanggung Jawab Modul Ini

- Unit kerja / jabatan / assign pejabat — `master-organisasi`
- Akses user↔instansi — `master-user-instansi`
- Alur surat, sekretaris, Plt/Plh
