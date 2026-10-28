# SPEC: vendor-katalog-view

| Field | Nilai |
|-------|-------|
| Status | Wave A UI (detail tab) |
| Plan | `docs/plans/22-e-katalog.md` |
| Parent | `vendor-katalog` |
| Menu | `017;Katalog Vendor;ti ti-tags/` (`onmenu=0`, skrip `423`) |

## Tujuan Modul

Detail item katalog penyedia + riwayat status + aksi ajukan review / arsip / ubah.

## Flow

1. Dibuka dari daftar lewat `useVendorKatalogView` (`katalog_item_id`).
2. Muat `item_get` (own vendor) + riwayat.
3. `item_submit` jika draf/ditolak; `item_archive` jika diizinkan status; ubah → buka `vendor-katalog-edit`.

## Aktor

Vendor terhubung + grup review tidak relevan di layar ini (hanya pemilik item).

## Tabel DB

Baca `katalog_item`, `katalog_item_dokumen`, `katalog_item_riwayat`; tulis status via submit/archive.

## Hubungan Modul

Composables ke `vendor-katalog-edit`; refresh daftar via `fw:katalog-item-saved`. Unggah/hapus dokumen hanya di form edit.

## option/action

| action_id | Deskripsi |
|-----------|-----------|
| `item_get` | Detail + dokumen + riwayat |
| `item_submit` | Ajukan review |
| `item_archive` | Arsipkan |
