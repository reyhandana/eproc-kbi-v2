# SPEC: master-kbli

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-09-08-split-master-data-modules.md` |
| Requirement | FSD-4.1; PRD §2, §5 (master KBLI); pecahan dari `master-data` |

## Tujuan Modul

Modul ini mengelola **katalog KBLI ber-edisi** per tenant: tahun, kode, nama, dan induk opsional (hierarki). Unique bisnis = `(tenant_id, kbli_tahun, kbli_kode)` — kode yang sama boleh muncul di tahun edisi berbeda.

Edisi yang dipakai aplikasi saat ini: **tahun 2023**. Tidak ada terbitan resmi BPS bernama “KBLI 2023”; katalog yang dipakai OSS/pengadaan sepanjang 2023 adalah **KBLI 2020** (Peraturan BPS No. 2/2020). Seed `102` menyimpan katalog itu sebagai `kbli_tahun = 2023`.

## Flow

1. Admin membuka modul `master-kbli` (`data_list`).
2. Admin melihat daftar KBLI tenant (paginasi, filter **Tahun** dari picklist tahun yang sudah ada di data via `data_list.tahun`, pencarian kode/nama).
3. Admin menambah/mengubah KBLI — **tahun wajib**; opsional memilih **induk** dari picklist `kbli_list` (filter tahun form yang sama).
4. Ubah ditolak bila `kbli_induk_id` = `kbli_id` sendiri (`SELF_PARENT`) atau induk beda tahun (`PARENT_YEAR_MISMATCH`).
5. Hapus ditolak bila punya anak KBLI atau dirujuk `vendor` / `usulan`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action |
| `admin-master-data` | CRUD KBLI |
| `admin-sistem` | Akses penuh |

## Tabel DB

### Ditulis

| Tabel (`MD_TABLE`) | Fungsi | Isolasi |
|--------------------|--------|---------|
| `md_kbli` | Katalog KBLI hierarkis per tahun edisi | `tenant_id` + `kbli_tahun` |

Kolom bisnis utama: `kbli_tahun`, `kbli_kode`, `kbli_nama`, `kbli_induk_id`.

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `md_kbli` (self) | modul ini | Picklist induk + join nama induk |
| `vendor`, `usulan` | transaksi | Cek rujukan hapus |
| `audit_log` | framework | Audit opsional |

## Hubungan Modul Lain

Picklist induk memakai `kbli_list` di modul yang sama (`picklist=true`, filter `kbli_tahun`) — bukan modul lain.

## Method Luar (Action Proxy)

Tidak ada (induk = `kbli_list` lokal).

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan jumlah KBLI + daftar `tahun` edisi unik | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `kbli_list` | `kbli` | `list` | Daftar KBLI (+ picklist induk) | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `kbli_insert` | `kbli` | `insert` | Tambah KBLI | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `kbli_update` | `kbli` | `update` | Ubah KBLI | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `kbli_delete` | `kbli` | `delete` | Hapus KBLI | `developer`, `admin-master-data`, `admin-sistem` | 1 |

Registrasi RBAC: `docs/database/script/077_insert_master-data-split_modules.sql`.

DDL tahun + unique: `docs/database/script/101_alter_md_kbli_tahun.sql`.

Seed katalog 2023 (KBLI 2020, 501 subgolongan 4 digit + 1789 kelompok 5 digit): `docs/database/script/102_seed_md_kbli_2023.sql`.

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocMdHelpers`, `eprocTenant`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`
- UI: `EprocMasterPage` (kolom tahun, filter tahun, picklist induk)

## Bukan Tanggung Jawab Modul Ini

- Jenis pengadaan, metode, tahap, profil evaluasi, vendor CRUD
- Terbitan resmi KBLI 2025 (edisi baru = baris `kbli_tahun` terpisah, bukan menimpa 2023)
