# SPEC: vendor-kualifikasi-view

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Pratinjau satu berkas kualifikasi milik penyedia. PDF tampil di panel, gambar tampil sebagai gambar, tipe lain diunduh.

## Flow

1. Dibuka dengan `vendor_dokumen_id`.
2. `kualifikasi.get` memuat bundel sendiri, lalu baris yang cocok ditampilkan di `AppDocumentPreview`.

### Status / state

Hanya baca.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh |
| `vendor` | Hanya berkas sendiri |

## Requirement yang Dicakup

- Pratinjau lampiran kualifikasi.

## Tabel DB

### Ditulis

Tidak menulis.

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `vendor_dokumen` | vendor | URL dan nama berkas |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor-kualifikasi` | dibuka dari | composable |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka pratinjau | `developer`, `vendor` | 0 |
| `kualifikasi_get` | `kualifikasi` | `get` | Muat berkas sendiri | `developer`, `vendor` | 0 |

## Event / Notifikasi

Tidak ada.

## Dependensi Helper `_shared`

- `eprocVendorService.penyediaProfil`

## Bukan Tanggung Jawab Modul Ini

- Mengunggah atau menghapus berkas.
