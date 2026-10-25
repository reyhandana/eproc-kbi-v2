# SPEC: vendor-profile-edit

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Form tab penuh profil penyedia: identitas, dokumen kelengkapan (NIB/KBLI, izin, akta, manajerial), PIC, alamat, pembayaran, pengalaman. Kebijakan data kritis penyedia Aktif tetap di layanan bersama.

## Flow

1. Dibuka `mode=edit` dengan `vendor_id` sendiri; opsional `tab` awal (termasuk `nib` / `izin` / `akta` / `manajerial`).
2. Simpan memakai aksi `vendor_*` (termasuk dokumen/pengurus/KBLI) dengan kebijakan own-data.
3. Setelah simpan, event `fw:vendor-profile-saved` menyegarkan `vendor-profile`.

### Status / state

Penyedia Aktif yang mengubah data kritis kembali ke Draft (aturan `eprocVendorService`, tidak diubah di modul ini).

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh |
| `vendor` | Hanya data sendiri |

## Requirement yang Dicakup

- Form data perusahaan + dokumen kualifikasi penyedia.

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `vendor`, `vendor_detail`, `vendor_dokumen`, `vendor_pengurus`, `vendor_alamat`, `vendor_bank`, `vendor_pengalaman` | Simpan bagian profil dan kelengkapan |

### Dibaca

Tabel yang sama, plus `fw_users` untuk PIC, `md_kbli` untuk picklist.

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
| `vendor_update` | `vendor` | `update` | Simpan identitas / KBLI | `developer`, `vendor` | 1 |
| `vendor_alamat_save` | `vendor_alamat` | `save` | Simpan alamat | `developer`, `vendor` | 1 |
| `vendor_pic_*` | `vendor_pic` | insert, update, delete | PIC | `developer`, `vendor` | 1 |
| `vendor_dokumen_*` | `vendor_dokumen` | insert, update, delete | Dokumen kelengkapan | `developer`, `vendor` | 1 |
| `vendor_pengurus_*` | `vendor_pengurus` | insert, update, delete | Manajerial | `developer`, `vendor` | 1 |
| `vendor_bank_*` | `vendor_bank` | insert, update, delete | Rekening | `developer`, `vendor` | 1 |
| `vendor_pengalaman_*` | `vendor_pengalaman` | insert, update, delete | Pengalaman | `developer`, `vendor` | 1 |
| `vendor_kbli_picklist` | `vendor` | `kbli_picklist` | Cari KBLI | `developer`, `vendor` | 0 |
| `vendor_file_upload` | `vendor` | `file_upload` | Unggah berkas | `developer`, `vendor` | 1 |

## Event / Notifikasi

`fw:vendor-profile-saved` di window browser.

## Dependensi Helper `_shared`

- `eprocVendorService`, `eprocVendorFormRules`

## Bukan Tanggung Jawab Modul Ini

- Persetujuan staf (`vendor-approval`).
