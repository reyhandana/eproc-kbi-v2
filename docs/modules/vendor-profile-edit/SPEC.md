# SPEC: vendor-profile-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Form tab penuh untuk identitas, PIC, alamat, pembayaran, dan pengalaman. Tab dokumen disembunyikan. Kebijakan data kritis penyedia Aktif tetap di layanan bersama.

## Flow

1. Dibuka `mode=edit` dengan `vendor_id` sendiri.
2. Simpan memakai aksi `vendor_*` yang sama dengan form staf, tetapi hanya bagian profil.
3. Setelah simpan, event `fw:vendor-profile-saved` menyegarkan `vendor-profile`.

### Status / state

Penyedia Aktif yang mengubah data kritis kembali ke Draft (aturan `eprocVendorService`, tidak diubah di modul ini).

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh |
| `vendor` | Hanya data sendiri |

## Requirement yang Dicakup

- Form data perusahaan penyedia.

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `vendor`, `vendor_detail`, `vendor_alamat`, `vendor_bank`, `vendor_pengalaman` | Simpan bagian profil |

### Dibaca

Tabel yang sama, plus `fw_users` untuk PIC.

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor-profile` | dibuka dari / kembali | event window |
| `vendor-edit` | layanan sama | bukan impor kode; staf tetap di modul itu |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka form | `developer`, `vendor` | 0 |
| `vendor_get` | `vendor` | `get` | Muat data | `developer`, `vendor` | 0 |
| `vendor_update` | `vendor` | `update` | Simpan identitas | `developer`, `vendor` | 1 |
| `vendor_alamat_save` | `vendor_alamat` | `save` | Simpan alamat | `developer`, `vendor` | 1 |
| `vendor_pic_insert` / `update` / `delete` | `vendor_pic` | insert, update, delete | PIC | `developer`, `vendor` | 1 |
| `vendor_bank_insert` / `update` / `delete` | `vendor_bank` | insert, update, delete | Rekening | `developer`, `vendor` | 1 |
| `vendor_pengalaman_insert` / `update` / `delete` | `vendor_pengalaman` | insert, update, delete | Pengalaman | `developer`, `vendor` | 1 |
| `vendor_file_upload` | `vendor` | `file_upload` | Unggah berkas profil | `developer`, `vendor` | 1 |

## Event / Notifikasi

`fw:vendor-profile-saved` di window browser.

## Dependensi Helper `_shared`

- `eprocVendorService`, `eprocVendorFormRules`

## Bukan Tanggung Jawab Modul Ini

- Dokumen kualifikasi dan persetujuan staf.
