# SPEC: vendor-katalog-edit

| Field | Nilai |
|-------|-------|
| Status | Wave A UI (form tab) |
| Plan | `docs/plans/22-e-katalog.md` |
| Parent | `vendor-katalog` |
| Menu | `017;Katalog Vendor;ti ti-tags/` (`onmenu=0`, skrip `423`) |

## Tujuan Modul

Form tambah/ubah item katalog milik penyedia (tab panel `onmenu=0`).

## Flow

1. Dibuka dari `vendor-katalog` lewat `useVendorKatalogEdit` dengan payload `mode`, optional `katalog_item_id`.
2. Create: `item_insert` setelah validasi minimal (nama, satuan, harga).
3. Edit: muat `item_get`, simpan `item_update`.
4. Sukses simpan → event `fw:katalog-item-saved`.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Penuh |
| Grup vendor e-katalog | Insert/update item milik vendor login |

## Tabel DB

`katalog_item` (insert/update); `katalog_item_dokumen` (unggah/hapus lampiran).

## Hubungan Modul

Hanya dispatcher `vendor-katalog-edit`. Daftar/detail di `vendor-katalog` / `vendor-katalog-view` via composable + event window.

## option/action

| action_id | Deskripsi |
|-----------|-----------|
| `item_get` | Muat satu item + dokumen + riwayat (own vendor) |
| `item_insert` | Buat draf |
| `item_update` | Ubah draf/ditolak |
| `item_dokumen_upload` | Unggah gambar/brosur (multipart; status draft/rejected) |
| `item_dokumen_delete` | Hapus lampiran (status draft/rejected) |

## Bukan Tanggung Jawab

- Ajukan review / arsip (modul `vendor-katalog-view`)
- Review internal (`katalog-review`)
