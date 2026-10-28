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
| `data_list` | `data` | `list` | Stub daftar kosong | 0 |

## Bukan Tanggung Jawab Modul Ini

- Mesin tahap tender / bidding / evaluasi paket
- Bridge wajib ke cluster `contract*`

## Konteks kerja actor (2026-10-28)

Modul ini (pembeli/internal) memakai `user_jabatan_id` dari penempatan jabatan aktif untuk resolve `config_tenant_id` (filter `tenant_id` domain). Bukan `fw_users.meta.tenant_id`. Action `user_jabatan_list` wajib. Modul `vendor-katalog-*` tetap meta sesi vendor.

