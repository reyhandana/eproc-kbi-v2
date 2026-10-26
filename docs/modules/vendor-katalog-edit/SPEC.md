# SPEC: vendor-katalog-edit

| Field | Nilai |
|-------|-------|
| Status | Wave A UI (form tab) |
| Plan | `docs/plans/22-e-katalog.md` |
| Parent | `vendor-katalog` |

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

`katalog_item` (insert/update).

## Hubungan Modul

Hanya dispatcher `vendor-katalog-edit`. Daftar/detail di `vendor-katalog` / `vendor-katalog-view` via composable + event window.

## option/action

| action_id | Deskripsi |
|-----------|-----------|
| `item_get` | Muat satu item (own vendor) |
| `item_insert` | Buat draf |
| `item_update` | Ubah draf/ditolak |

## Bukan Tanggung Jawab

- Ajukan review / arsip (modul `vendor-katalog-view`)
- Review internal (`katalog-review`)
