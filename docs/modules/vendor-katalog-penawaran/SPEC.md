# SPEC: vendor-katalog-penawaran

| Field | Nilai |
|-------|-------|
| Status | Gelombang B (aktif) |
| Plan | `docs/plans/22-e-katalog.md` |
| Menu | `017;Katalog Vendor;ti ti-tags/` (skrip `423`; sebelumnya Portal Vendor) |
| Requirement | Kandidat / Pluggable e-katalog |

## Tujuan Modul

Inbox undangan RFQ e-katalog milik penyedia: jawab harga atau tolak.

## Flow

1. Vendor melihat undangan (`diundang` / `revisi`).
2. Dialog jawab: isi harga per baris → `ditawarkan`.
3. Atau tolak undangan → `ditolak_vendor`.

Own-data: hanya baris `vendor_id` milik user login.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Penuh |
| `vendor` | Inbox + jawab / tolak |

## Tabel DB

**Dibaca/ditulis:** `katalog_penawaran`, `katalog_penawaran_vendor`, `katalog_penawaran_vendor_item`, `katalog_penawaran_item`

## Daftar option/action

| action_id | option | action | Deskripsi | log |
|-----------|--------|--------|-----------|-----|
| `data_list` | data | list | Akses modul | 0 |
| `penawaran_list` | penawaran | list | Inbox | 0 |
| `penawaran_get` | penawaran | get | Detail undangan | 0 |
| `penawaran_respond` | penawaran | respond | Kirim harga | 1 |
| `penawaran_reject` | penawaran | reject | Tolak undangan | 1 |

## `_shared`

`eprocKatalogService`, `eprocKatalogHelpers`
