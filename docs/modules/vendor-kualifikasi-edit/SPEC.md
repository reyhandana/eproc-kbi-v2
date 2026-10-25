# SPEC: vendor-kualifikasi-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Form dokumen kualifikasi: NIB & KBLI, izin, akta, manajerial. Tab lain disembunyikan. Perorangan tidak melihat NIB, akta, dan manajerial.

## Flow

1. Dibuka dengan `vendor_id` dan `initial_tab`.
2. Simpan memakai aksi dokumen/pengurus/KBLI layanan vendor yang sama.
3. Event `fw:vendor-kualifikasi-saved` menyegarkan daftar.

### Status / state

Perubahan KBLI atau pengurus pada penyedia Aktif dapat mengembalikan status ke Draft (kebijakan layanan, tidak diubah di sini).

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh |
| `vendor` | Hanya dokumen sendiri |

## Requirement yang Dicakup

- Form dokumen, cermin tab dokumen `vendor-edit`.

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `vendor_dokumen`, `vendor_pengurus`, `vendor_detail` | Berkas, pengurus, KBLI |

### Dibaca

Tabel yang sama.

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor-kualifikasi` | dibuka dari | event window |
| `vendor-edit` | layanan sama | staf tetap memakai modul itu; grant vendor pada `vendor-edit` dicabut |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka form | `developer`, `vendor` | 0 |
| `vendor_get` | `vendor` | `get` | Muat data | `developer`, `vendor` | 0 |
| `vendor_update` | `vendor` | `update` | Simpan KBLI | `developer`, `vendor` | 1 |
| `vendor_dokumen_insert` / `update` / `delete` | `vendor_dokumen` | insert, update, delete | Dokumen | `developer`, `vendor` | 1 |
| `vendor_pengurus_insert` / `update` / `delete` | `vendor_pengurus` | insert, update, delete | Pengurus | `developer`, `vendor` | 1 |
| `vendor_kbli_picklist` | `vendor` | `kbli_picklist` | Cari KBLI | `developer`, `vendor` | 0 |
| `vendor_file_upload` | `vendor` | `file_upload` | Unggah berkas | `developer`, `vendor` | 1 |

## Event / Notifikasi

`fw:vendor-kualifikasi-saved`.

## Dependensi Helper `_shared`

- `eprocVendorService`, `eprocVendorFormRules`

## Bukan Tanggung Jawab Modul Ini

- Identitas perusahaan dan ajukan verifikasi.
