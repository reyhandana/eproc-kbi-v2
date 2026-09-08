# SPEC: master-user-instansi

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Port struktur organisasi eoffice-asei (V1) |
| Requirement | FSD-8.3, PRD §5 (akses instansi per user) |

## Tujuan Modul

Mengelola cakupan **user ↔ instansi** (`user_instansi`): instansi mana yang boleh dipakai user di toolbar/boot. Baris bisa berasal dari jabatan aktif (otomatis) atau assign manual.

## Flow

1. Admin melihat daftar paginasi (filter instansi/keyword).
2. Admin menambah pasangan user–instansi (idempoten).
3. Admin menyinkron dari jabatan aktif (`data_sync_user`).
4. Hapus ditolak jika pasangan masih didukung jabatan aktif (`from_jabatan`).

### Status / state

Keberadaan baris = akses. Tidak ada kolom status terpisah.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh |
| `admin-master-data` | CRUD / sync |
| `admin-sistem` | CRUD / sync |

## Requirement yang Dicakup

- FSD-8.3 — user dalam struktur organisasi
- PRD §5 — manajemen akses

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `user_instansi` | Cakupan instansi per user |

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `instansi` | `master-instansi` | Label + picklist |
| `user_jabatan`, `organisasi` | `master-organisasi` | Flag `from_jabatan` + sync |
| `fw_users` | framework | Nama / username |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-organisasi` | baca jabatan | Knex; assign pejabat juga menulis tabel ini |
| `master-instansi` | baca instansi | Knex |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada. Boot memakai `picklistInstansiForActor` di `eprocStruktur`.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar paginasi | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `data_insert` | `data` | `insert` | Tambah akses instansi | sama | 1 |
| `data_delete` | `data` | `delete` | Hapus akses (bukan from_jabatan) | sama | 1 |
| `data_sync_user` | `data` | `sync_user` | Sinkron dari jabatan aktif | sama | 1 |
| `picklist_instansi` | `picklist` | `instansi` | Picklist instansi tenant | sama | 0 |
| `picklist_users` | `picklist` | `users` | Cari user aktif | sama | 0 |

Registrasi: `docs/database/script/093_insert_master-user-instansi_module.sql`.

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocStruktur` — `refreshUserInstansi`, `userInstansiFromJabatan`
- `eprocTenant`, `fwModuleHelpers`, `fwUserFacingErrors`

## Bukan Tanggung Jawab Modul Ini

- CRUD instansi / unit / jabatan
- Penugasan pejabat (hanya membaca dampaknya)
