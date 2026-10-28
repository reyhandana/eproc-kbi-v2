# SPEC: vendor-katalog

| Field | Nilai |
|-------|-------|
| Status | Wave A UI (daftar item penyedia) |
| Plan | `docs/plans/22-e-katalog.md` |
| Menu | `017;Katalog Vendor;ti ti-tags/` (skrip `423`; sebelumnya Portal Vendor) |
| Requirement | Kandidat / Pluggable e-katalog (belum ada FSD khusus) |

## Tujuan Modul

Kelola katalog produk dan jasa milik penyedia untuk marketplace.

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
| `data_list` | `data` | `list` | Stub daftar kosong | 0 |

## Bukan Tanggung Jawab Modul Ini

- Mesin tahap tender / bidding / evaluasi paket
- Bridge wajib ke cluster `contract*`
