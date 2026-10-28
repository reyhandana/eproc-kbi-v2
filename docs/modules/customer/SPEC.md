# SPEC: customer

| Field | Nilai |
|-------|-------|
| Status | Implemented (Plan 18 Fase 3) |
| Plan | `docs/plans/18-customer.md` |
| Requirement | FSD-11.2 |

## Tujuan Modul

Master **mitra/pelanggan non-vendor**, terpisah dari tabel `vendor`. Aktif jika `customer_enabled`. Tidak dipakai untuk tender/penyedia.

## Flow

1. Admin sistem menambah/ubah/hapus `customer`.
2. List + pencarian nama/kontak.
3. Tidak ada alur tender.

## Aktor

| `group_id` | Peran |
|------------|-------|
| `developer` | Semua |
| `admin-sistem` | CRUD |

## Tabel DB

| Tabel | Fungsi |
|-------|--------|
| `customer` | `customer_nama`, `customer_alamat`, `customer_kontak` |

Tidak menulis `vendor`. Integrasi FPPMKL/mitra = tidak dikerjakan di MVP Fase 3 ini.

## Hubungan dengan Modul Lain

| Modul | Arah | Mekanisme |
|-------|------|-----------|
| `config-engine` | baca flag | `customer_enabled` |

## Daftar option/action

| action_id | option | action | Deskripsi | log |
|-----------|--------|--------|-----------|-----|
| `data_list` | `data` | `list` | Akses modul | 0 |
| `customer_list` | `customer` | `list` | Daftar | 0 |
| `customer_get` | `customer` | `get` | Detail | 0 |
| `customer_insert` | `customer` | `insert` | Tambah | 1 |
| `customer_update` | `customer` | `update` | Ubah | 1 |
| `customer_delete` | `customer` | `delete` | Hapus | 1 |

## Dependensi Helper `_shared`

- `eprocTenant`, `eprocFlags`, `eprocAudit`, `fwModuleHelpers`, `fwUserFacingErrors`
- UI: `eprocMasterPage.css` + layout `pl-page` (pola master list rule 32); dialog `AppModalDialog`

## Bukan Tanggung Jawab Modul Ini

- Vendor tender, bidding, kontrak
- FPPMKL / penilaian mitra (lanjutan)
