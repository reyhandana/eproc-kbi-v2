# SPEC: master-kelengkapan

| Field | Nilai |
|-------|-------|
| Status | Implementasi |

## Tujuan Modul

Katalog jenis kelengkapan penyedia: kelompok, wajib review, kritis, bobot, masa berlaku, dan `berlaku_tipe` (`perorangan`, `badan`, atau `semua`). Bagian profil (Identitas, PIC, Alamat, Manajerial, Pembayaran, Pengalaman) masuk katalog sebagai jenis `form` berbobot 1. Jenis yang cara isinya berkas (`file` atau `form_file`) boleh menyimpan `jenis_dokumen_kode` dari katalog `md_jenis_dokumen` (flag `kelengkapan-vendor`). Isian murni (`form`) tidak ditautkan. Bobot tidak dipakai untuk persen onboarding.

## Flow

1. Daftar jenis per instansi.
2. Tambah atau ubah jenis pada kelompok yang sudah ada.

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Akses penuh |
| `admin-master-data` | Mengelola katalog |

## Tabel DB

`vendor_requirement_group`, `vendor_requirement_type` (kolom `jenis_dokumen_kode`). Baca `md_jenis_dokumen` + `md_jenis_dokumen_flag`.

## Option / action

`data_list`, `group_list`, `type_save`, `jenis_dokumen_list`.
