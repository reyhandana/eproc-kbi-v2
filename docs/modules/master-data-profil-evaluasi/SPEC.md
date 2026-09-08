# SPEC: master-data-profil-evaluasi

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/plans/2026-09-08-split-master-data-modules.md` |
| Requirement | FSD-4.1; PRD §2, §5 (profil evaluasi); pecahan dari `master-data` |

## Tujuan Modul

Modul ini mengelola **profil metode evaluasi** per tenant (formula, status, ambang skor, komponen berbobot) serta menampilkan katalog **formula evaluasi** dan **tipe ronde bidding** (read-only). Action `set_default` menulis FK `evaluasi_metode_id` ke baris **`md_metode`** dan/atau **`md_jenis_pengadaan`** milik modul tetangga (via Knex, bukan panggil handler modul lain).

## Flow

1. Admin membuka modul `master-data-profil-evaluasi` (`data_list`).
2. Tab **Profil** (Card + AppTable, pola `master-data-metode`): daftar profil tenant + CRUD; komponen berbobot (total skor = 100); set default ke metode/jenis.
3. Tab **Katalog formula** / **Tipe ronde**: baca-only dari katalog global.
4. `set_default`: pilih metode dan/atau jenis dari picklist lokal → handler update `md_metode.evaluasi_metode_id` / `md_jenis_pengadaan.evaluasi_metode_id`.

### Status / state

Profil: `draft` | `aktif` | `nonaktif`. Profil `nonaktif` tidak boleh ditetapkan sebagai default baru. Komponen skor: bobot agregat harus 100; `harga_otomatis` wajib tipe `skor`.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh semua action (wajib development) |
| `admin-master-data` | Aktor utama: CRUD profil & komponen, set default |
| `admin-sistem` | Akses penuh |

## Requirement yang Dicakup

- FSD-4.1 — profil evaluasi & komponen berbobot
- PRD §2 — method engine (formula & profil default)
- Plan split master-data Task 10

## Tabel DB

### Ditulis (milik modul ini)

| Tabel (`MD_TABLE`) | Fungsi | Isolasi |
|--------------------|--------|---------|
| `md_evaluasi_metode` | Profil evaluasi tenant | `tenant_id` |
| `md_evaluasi_metode_komponen` | Komponen berbobot per profil | `tenant_id` |

### Ditulis via `set_default` (tabel tetangga)

| Tabel | Kolom di-update | Catatan |
|-------|-----------------|---------|
| `md_metode` | `evaluasi_metode_id` | Milik `master-data-metode`; di-update Knex dari action ini |
| `md_jenis_pengadaan` | `evaluasi_metode_id` | Milik `master-data-jenis-pengadaan`; di-update Knex dari action ini |

### Dibaca (katalog / shared)

| Tabel | Isolasi | Fungsi |
|-------|---------|--------|
| `md_evaluasi_formula` | global | Picklist form profil + tab katalog |
| `md_bidding_tipe_ronde` | global | Tab katalog ronde |
| `md_metode`, `md_jenis_pengadaan` | tenant | Picklist set default (read) |
| `paket` | transaksi | Cek rujukan sebelum hapus profil |
| `audit_log` | framework | Jejak audit opsional |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `master-data-metode` | baca/tulis `md_metode.evaluasi_metode_id` | Knex di `evaluasi_metode_set_default`; picklist read |
| `master-data-jenis-pengadaan` | baca/tulis `md_jenis_pengadaan.evaluasi_metode_id` | Knex di `evaluasi_metode_set_default`; picklist read |
| `master-data-metode`, `master-data-jenis-pengadaan` | baca profil | Join/picklist `picklist_evaluasi_metode` di modul mereka |

Tidak boleh: impor handler modul lain, `module('modul-lain', …)` dari Vue.

## Method Luar yang Tersedia (Action Proxy)

| action_id | Untuk siapa (konsep) | Isi |
|-----------|----------------------|-----|
| `picklist_metode` | Dialog set default | Daftar metode tenant |
| `picklist_jenis_pengadaan` | Dialog set default | Daftar jenis pengadaan tenant |

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Ringkasan jumlah profil, formula, tipe ronde | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `evaluasi_metode_list` | `evaluasi_metode` | `list` | Daftar profil + join formula | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `evaluasi_metode_insert` | `evaluasi_metode` | `insert` | Tambah profil | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `evaluasi_metode_update` | `evaluasi_metode` | `update` | Ubah profil | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `evaluasi_metode_delete` | `evaluasi_metode` | `delete` | Hapus profil | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `evaluasi_metode_set_default` | `evaluasi_metode` | `set_default` | Update FK default di `md_metode` / `md_jenis_pengadaan` | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `evaluasi_metode_komponen_list` | `evaluasi_metode_komponen` | `list` | Daftar komponen per profil | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `evaluasi_metode_komponen_insert` | `evaluasi_metode_komponen` | `insert` | Tambah komponen (validasi bobot) | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `evaluasi_metode_komponen_update` | `evaluasi_metode_komponen` | `update` | Ubah komponen | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `evaluasi_metode_komponen_delete` | `evaluasi_metode_komponen` | `delete` | Hapus komponen | `developer`, `admin-master-data`, `admin-sistem` | 1 |
| `evaluasi_formula_list` | `evaluasi_formula` | `list` | Katalog formula (read-only) | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `bidding_tipe_ronde_list` | `bidding_tipe_ronde` | `list` | Katalog tipe ronde (read-only) | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `picklist_metode` | `picklist` | `metode` | Picklist metode untuk set default | `developer`, `admin-master-data`, `admin-sistem` | 0 |
| `picklist_jenis_pengadaan` | `picklist` | `jenis_pengadaan` | Picklist jenis untuk set default | `developer`, `admin-master-data`, `admin-sistem` | 0 |

Registrasi RBAC: `docs/database/script/077_insert_master-data-split_modules.sql` (eksekusi manual).

## Event / Notifikasi

| Peristiwa | Kanal | Penerima |
|-----------|-------|----------|
| — | — | Tidak ada |

## Dependensi Helper `_shared`

- `eprocMdHelpers` — `MD_TABLE`, validasi bobot/komponen/status default, `MASTER_DATA_MSG`
- `eprocTenant` — `resolveTenantId`
- `eprocAudit` — `writeAudit`
- `fwModuleHelpers` — `listResponse`, `parsePageLimit`, `applyKeywordIlike`
- UI: `ProfilEvaluasiView` (Card + AppTable + Tabs, pola `master-data-metode`)

## Batas Tanggung Jawab

- Tidak menghitung rumus pemenang di runtime UI.
- Tidak CRUD katalog formula / tipe ronde (read-only).
- Tidak mengelola baris `md_metode` / `md_jenis_pengadaan` selain update FK via `set_default`.
