# SPEC: master-kelengkapan

| Field | Nilai |
|-------|-------|
| Status | Implementasi |

## Tujuan Modul

Katalog jenis kelengkapan penyedia: kelompok, wajib review, kritis, bobot, masa berlaku.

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
