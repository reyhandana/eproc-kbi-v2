# SPEC: master-persyaratan

| Field | Nilai |
|-------|-------|
| Status | Implementasi |

## Tujuan Modul

Katalog persyaratan tender: strategi sumber `profile_only`, `profile_or_upload`, atau `tender_upload`, plus pemetaan ke jenis kelengkapan (`all`, `any`, `conditional`). Strategi yang melibatkan unggah boleh menyimpan `jenis_dokumen_kode` (flag `persyaratan-tender`). Strategi dari profil saja tidak ditautkan.

## Flow

1. Daftar persyaratan dan petanya.
2. Tambah atau ubah persyaratan lewat dialog. Mode unggahan tender menghapus peta.
3. Simpan peta bersama persyaratan. `conditional` disimpan dan belum dievaluasi.

## Aktor

| `group_id` | Peran |
|------------|--------|
| `developer` | Akses penuh |
| `admin-master-data` | Mengelola katalog |

## Tabel DB

`tender_requirement_group`, `tender_requirement_type` (kolom `jenis_dokumen_kode`), `tender_requirement_vendor_map`, baca `vendor_requirement_type` dan `md_jenis_dokumen`.

## Option / action

`data_list`, `type_save`, `map_save`, `jenis_dokumen_list`.
