# SPEC: katalog-marketplace

| Field | Nilai |
|-------|-------|
| Status | Stub menu (UI/DDL menyusul) |
| Plan | `docs/plans/22-e-katalog.md` |
| Requirement | Kandidat / Pluggable e-katalog (belum ada FSD khusus) |

## Tujuan Modul

Jelajahi katalog, beli langsung, atau minta penawaran multi-vendor.

## Flow

1. Pengguna membuka menu → stub menampilkan info bahwa fitur sedang disiapkan.
2. Gelombang berikutnya: DDL `katalog_*` + list/detail/form sesuai plan 22.

### Status / state

Belum ada transaksi domain di stub ini.

## Aktor

| `group_id` | Peran di modul ini |
|------------|-------------------|
| `developer` | Akses penuh |
| (lihat plan 22 §6) | Sesuai modul |

## Tabel DB

Belum — menunggu skrip DDL ≥348.

## Hubungan dengan Modul Lain

Cluster e-katalog: `vendor-katalog`, `katalog-marketplace`, `katalog-review`, `katalog-penawaran`, `katalog-kontrak` (+ sisi vendor). Interaksi lewat tabel domain bersama, bukan `module('modul-lain')` dari Vue.

## Daftar option/action

| action_id | option | action | Deskripsi | log |
|-----------|--------|--------|-----------|-----|
| `data_list` | `data` | `list` | Alias browse (paginasi) | 0 |
| `item_browse` | `item` | `browse` | Grid produk published per `instansi_id` | 0 |
| `picklist_user_instansi` | `picklist` | `user_instansi` | Picklist instansi actor (`user_instansi`) | 0 |

## Bukan Tanggung Jawab Modul Ini

- Mesin tahap tender / bidding / evaluasi paket
- Bridge wajib ke cluster `contract*`

## Konteks kerja actor (2026-10-29)

Browse memakai `instansi_id` dari `user_instansi` (opsional `params.instansi_id` bila multi-instansi). Tidak memakai `user_jabatan_id`. Action `picklist_user_instansi` untuk fallback picker. Filter domain: `katalog_item.instansi_id`. Modul `vendor-katalog-*` tetap meta sesi vendor.

