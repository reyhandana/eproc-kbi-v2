# SPEC: master-kelengkapan

| Field | Nilai |
|-------|-------|
| Status | Implementasi |

## Tujuan Modul

Katalog jenis kelengkapan penyedia: kelompok, wajib review, kritis, bobot, masa berlaku. Bagian profil (Identitas, PIC, Alamat, Manajerial, Pembayaran, Pengalaman) masuk katalog sebagai jenis `form` berbobot 1. Identitas satu jenis; lengkap bila semua field wajib identitas valid.

## Flow

1. Daftar jenis per instansi.
2. Tambah atau ubah jenis pada kelompok yang sudah ada.

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Akses penuh |
| `admin-master-data` | Mengelola katalog |

## Tabel DB

`vendor_requirement_group`, `vendor_requirement_type`.

## Option / action

`data_list`, `group_list`, `type_save`.
