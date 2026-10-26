# SPEC: master-organisasi

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Port struktur organisasi eoffice-asei (V1) |
| Requirement | FSD-8.3, PRD §5 (struktur organisasi berhierarki, jabatan) |

## Tujuan Modul

Hub **unit kerja** (`organisasi` tree), **jabatan** (kursi di unit), dan **penugasan pejabat** (`user_jabatan`). Unit kerja = baris `organisasi` (bukan tabel `unit_kerja` terpisah).

## Flow

1. Admin memilih instansi (toolbar / boot `user_context`).
2. Admin dapat mencari unit/jabatan lewat search bar (klik hasil → buka unit + highlight jabatan).
3. Admin memilih mode tampilan **Daftar** (pohon) atau **Struktur** (org chart Vue Flow).
4. Admin melihat pohon unit (Daftar) lalu daftar jabatan + pejabat di kanan; mode Struktur hanya org chart (klik unit = pilih; kelola jabatan di Daftar).
5. Admin menambah/ubah/hapus unit (kode unik per instansi; parent di instansi yang sama).
6. Admin menambah/ubah/hapus jabatan di unit terpilih (`status_kepala` 0/1).
   - **Kepala:** `jabatan_kode` = `organisasi_kode` unit; maksimal satu kepala per unit.
   - **Non-kepala:** `jabatan_kode` = `{organisasi_kode}.{4 digit}` (contoh `1.01.1000`); suffix otomatis mulai `1000` bila kosong.
7. Admin menugaskan user ke jabatan — snapshot nama/kode disimpan; `is_primary=1` untuk penugasan definitif pertama; `refreshUserInstansi` menyinkron `user_instansi`.
8. Akhiri penugasan (`user_jabatan.active=0`).

### Status / state

`organisasi.active` / `jabatan.active` / `user_jabatan.active` = 1 aktif, 0 nonaktif.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh |
| `admin-master-data` | CRUD unit, jabatan, assign |
| `admin-sistem` | CRUD unit, jabatan, assign |

## Requirement yang Dicakup

- FSD-8.3 — struktur organisasi berhierarki, jabatan
- PRD §5 — user/grup/jabatan
- BRD BO-03 — approval mengikuti jabatan (data master di sini)

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `organisasi` | Unit kerja (tree `parent_id`) |
| `jabatan` | Kursi di unit |
| `user_jabatan` | Penugasan user ↔ jabatan + snapshot |
| `user_instansi` | Sinkron akses instansi dari jabatan aktif |

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `instansi` | `master-instansi` | Scope instansi |
| `instansi_level` | `master-level-instansi` | Tier instansi |
| `organisasi_level` | `master-level` | Jenjang unit |
| `fw_users` | framework | Nama pejabat, picklist user |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-instansi` | baca `instansi` | Knex |
| `master-user-instansi` | tulis `user_instansi` | `refreshUserInstansi` di `_shared` |
| `usulan-edit` | tidak dipanggil | Picklist unit lewat action lokal usulan + `eprocStruktur` |

Tidak boleh: `module('master-instansi', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

Tidak ada untuk Vue modul lain. Helper `_shared/eprocStruktur` (`listStrukturJabatan`, `getStrukturUserContext`) dipakai handler lain.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Daftar unit per instansi | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `data_insert` | `data` | `insert` | Tambah unit | sama | 1 |
| `data_update` | `data` | `update` | Ubah unit | sama | 1 |
| `data_delete` | `data` | `delete` | Hapus unit | sama | 1 |
| `jabatan_list` | `jabatan` | `list` | Jabatan + pejabat per unit | sama | 0 |
| `jabatan_search` | `jabatan` | `search` | Cari jabatan se-instansi | sama | 0 |
| `jabatan_insert` | `jabatan` | `insert` | Tambah jabatan | sama | 1 |
| `jabatan_update` | `jabatan` | `update` | Ubah jabatan | sama | 1 |
| `jabatan_delete` | `jabatan` | `delete` | Hapus jabatan | sama | 1 |
| `user_jabatan_insert` | `user_jabatan` | `insert` | Assign pejabat | sama | 1 |
| `user_jabatan_delete` | `user_jabatan` | `delete` | Akhiri penugasan | sama | 1 |
| `picklist_instansi` | `picklist` | `instansi` | Semua instansi tenant | sama | 0 |
| `picklist_user_instansi` | `picklist` | `user_instansi` | Instansi actor | sama | 0 |
| `picklist_level` | `picklist` | `level` | Jenjang unit | sama | 0 |
| `picklist_parent` | `picklist` | `parent` | Unit parent | sama | 0 |
| `picklist_users` | `picklist` | `users` | Cari user aktif | sama | 0 |

Registrasi: `docs/database/script/092_insert_master-organisasi_module.sql`.

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocStruktur` — `listStrukturJabatan`, `getStrukturUserContext`, `refreshUserInstansi`, `picklistInstansiForActor`
- `eprocTenant`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`

## UI — mode Struktur (Vue Flow)

- Toggle header **Daftar** | **Struktur**.
- Mode Struktur: kanvas org chart penuh (`@vue-flow/core` + Background + Controls), layout lokal `components/orgFlowLayout.js` — **tanpa** panel jabatan.
- Klik kotak unit = pilih unit (aksi ubah/hapus di header chart); kelola jabatan di mode **Daftar**.
- Mode Daftar: panel jabatan = kartu kepala + baris pejabat/jabatan lain.
- Pustaka sudah ada di `apps/web` (dipakai juga modul `presentation`) — tidak menambah dependency baru.

## Bukan Tanggung Jawab Modul Ini

- Alur SM/SK, sekretaris, Plt/Plh, tim kerja adhoc, Excel
- Modul histori penugasan
- Form usulan / rencana
