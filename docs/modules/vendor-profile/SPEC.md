# SPEC: vendor-profile

| Field | Nilai |
|-------|-------|
| Status | Implementasi |
| Plan | `docs/superpowers/specs/2026-10-25-vendor-portal-modules-design.md` |

## Tujuan Modul

Data perusahaan penyedia yang login: identitas, PIC, alamat, pembayaran, pengalaman, dan ajukan verifikasi. Bukan dokumen kualifikasi.

## Flow

1. `profil.get` memuat bundel own-data (`penyediaProfil`).
2. Ubah membuka `vendor-profile-edit`.
3. Ajukan verifikasi memakai `profil.submit`. Tiket bantuan memakai `profil.tiket_create`.

### Status / state

Status penyedia tetap di tabel `vendor` (`draft`, `pending`, `active`, `rejected`). Pengajuan hanya dari status yang diizinkan layanan.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Akses penuh |
| `vendor` | Hanya profil sendiri |

## Requirement yang Dicakup

- Lengkapi data non-dokumen dan ajukan verifikasi.

## Tabel DB

### Ditulis

| Tabel | Fungsi |
|-------|--------|
| `vendor`, `vendor_verifikasi`, `vendor_tiket` | Ajukan verifikasi dan tiket, lewat layanan bersama |

### Dibaca

| Tabel | Pemilik | Alasan |
|-------|---------|--------|
| `vendor` dan anak (alamat, bank, pengalaman, user) | vendor | Tampilan profil |

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `vendor-profile-edit` | form | `useVendorProfileEdit`, event `fw:vendor-profile-saved` |
| `vendor-kualifikasi` | terpisah | dokumen tidak di modul ini |

## Method Luar yang Tersedia (Action Proxy)

Tidak ada.

## Daftar option/action

| action_id | option | action | Deskripsi | Group | log |
|-----------|--------|--------|-----------|-------|-----|
| `data_list` | `data` | `list` | Buka profil | `developer`, `vendor` | 0 |
| `profil_get` | `profil` | `get` | Muat profil sendiri | `developer`, `vendor` | 0 |
| `profil_submit` | `profil` | `submit` | Ajukan verifikasi | `developer`, `vendor` | 1 |
| `profil_tiket_create` | `profil` | `tiket_create` | Tiket bantuan | `developer`, `vendor` | 1 |

## Event / Notifikasi

Pengajuan verifikasi mengikuti notifikasi yang sudah ada di `vendorSubmit`.

## Dependensi Helper `_shared`

- `eprocVendorService` (`penyediaProfil`, `vendorSubmit`, `vendorTiketCreate`)

## Bukan Tanggung Jawab Modul Ini

- NIB, izin, akta, manajerial (`vendor-kualifikasi`).
- Menyetujui verifikasi (`vendor-approval`).
