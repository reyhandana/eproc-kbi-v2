# SPEC: fw-demo

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | Plan chat + rule `30_addon_fw-demo-mode` |
| Requirement | Mode demo impersonation (FW) |

## Tujuan Modul

Mengelola daftar **user persona** yang boleh dipilih akun login `demo` saat `FW_DEMO_MODE=true`. Modul ini hanya konfigurasi daftar; runtime impersonasi hidup di shell auth/boot/dispatcher FW (bukan di handler modul ini).

## Flow

1. Developer membuka **Pengaturan Demo** (menu Developer).
2. Menambah / menonaktifkan / menghapus user dari daftar persona.
3. Operator login sebagai `demo` / `demoeproc2026` → layar kosong + petunjuk.
4. Dari menu profil → pilih persona → boot ulang dengan hak akses & identitas persona (nama bertanda `(Demo)`).
5. Insert/update data bisnis memakai `user_id` persona.

### Status / state

Tidak ada state mesin bisnis — daftar persona `active` 0/1.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Kelola daftar persona (penuh) |

## Requirement yang Dicakup

- Daftar persona untuk akun demo
- Isolasi: Vue hanya `module('fw-demo', …)`
- Seed user `demo` tanpa grup (skrip 343)

## Tabel DB

### Ditulis (milik modul ini)

| Tabel | Fungsi |
|-------|--------|
| `fw_demo_persona` | Daftar user persona + urutan + aktif |

### Dibaca (milik modul lain / fw)

| Tabel | Pemilik | Alasan baca |
|-------|---------|-------------|
| `fw_users` | FW | Picklist & tampilan nama/username |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| Auth / boot FW | baca `fw_demo_persona` + `fw_sessions.impersonate_user_id` | Service `fwDemoMode` di `apps/api` — bukan panggilan modul |

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa | Isi |
|-----------|-------------|-----|
| — | — | Tidak ada |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Alias akses / list | `developer` | 0 |
| `persona_list` | `persona` | `list` | Daftar persona | `developer` | 0 |
| `persona_insert` | `persona` | `insert` | Tambah persona | `developer` | 1 |
| `persona_update` | `persona` | `update` | Ubah label/urutan/aktif | `developer` | 1 |
| `persona_delete` | `persona` | `delete` | Hapus persona | `developer` | 1 |
| `user_picklist` | `user` | `picklist` | Picklist user | `developer` | 0 |

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `fwModuleHelpers` (paging / LIKE)
- `fwUserFacingErrors`

## Bukan Tanggung Jawab Modul Ini

- Login JWT / endpoint `/api/auth/demo-impersonate` / `demo-stop`
- Resolve effective user di dispatcher
- UI menu profil header
