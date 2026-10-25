# SPEC: vendor-kualifikasi

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Daftar dokumen kualifikasi milik penyedia: NIB & KBLI, izin, akta, manajerial. Perorangan tidak melihat bagian badan usaha.

## Flow

1. `kualifikasi.get` memakai `penyediaProfil` (own-data).
2. Kartu bagian membuka `vendor-kualifikasi-edit` pada tab itu.
3. Berkas yang punya URL membuka `vendor-kualifikasi-view`.

### Status / state

Tidak mengubah status verifikasi. Ajukan verifikasi tetap di `vendor-profile`.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh |
| `vendor` | Hanya dokumen sendiri |

## Requirement yang Dicakup

- Pintu dokumen penyedia, cermin bagian dokumen `vendor-edit`.

## Tabel DB

### Ditulis

Tidak menulis (simpan di form).

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `vendor`, `vendor_detail`, `vendor_dokumen`, `vendor_pengurus` | vendor | Daftar bagian dan berkas |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor-kualifikasi-edit` | form | `useVendorKualifikasiEdit`, event `fw:vendor-kualifikasi-saved` |
| `vendor-kualifikasi-view` | pratinjau | `useVendorKualifikasiView` |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Akses daftar | `developer`, `vendor` | 0 |
| `kualifikasi_get` | `kualifikasi` | `get` | Muat dokumen sendiri | `developer`, `vendor` | 0 |

## Event / Notifikasi

Mendengar `fw:vendor-kualifikasi-saved`.

## Dependensi Helper `_shared`

- `eprocVendorService.penyediaProfil`

## Bukan Tanggung Jawab Modul Ini

- Data perusahaan non-dokumen dan ajukan verifikasi.
